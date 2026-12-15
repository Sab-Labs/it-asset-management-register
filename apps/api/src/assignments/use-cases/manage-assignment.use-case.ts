import { Injectable, Logger } from '@nestjs/common';
import { toDbCondition, toDbStatus } from '../../assets/asset-rules';
import type { AssetConditionCode } from '../../assets/asset-rules';
import { AuditService } from '../../audit/audit.service';
import { NotificationService } from '../../notifications/notification.service';
import { badRequest, conflict, forbidden, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import {
  assertAllocationDate,
  assetStatusAfter,
  fromDbAssignmentStatus,
  initialAssignmentStatus,
  nextAssignmentStatus,
  toDbAssignmentStatus,
  todayInTimeZone,
} from '../assignment-rules';
import type { AssignmentAction } from '../assignment-rules';
import { AssignmentRepository } from '../assignment.repository';
import type { AssignmentRecord, AssignmentStepData } from '../assignment.repository';

export interface AllocationInput {
  readonly assetId: string;
  readonly employeeId: string;
  readonly allocatedOn: string;
  readonly condition: AssetConditionCode;
  readonly remarks: string | null;
}

const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

function notAvailable(): never {
  throw conflict('ASSET_NOT_AVAILABLE', 'Only an Available asset can be allocated');
}

/**
 * Allocation and its workflow (REQ Module 6). Every step validates the action and the object,
 * then writes the assignment, the asset, the lifecycle event and the audit row in one
 * serializable transaction (BR-15). State is re-checked by conditional updates (T79).
 */
@Injectable()
export class ManageAssignmentUseCase {
  private readonly logger = new Logger(ManageAssignmentUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentRepository,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async allocate(
    auth: AuthContext,
    input: AllocationInput,
    origin: RequestOrigin,
  ): Promise<AssignmentRecord> {
    // SOD-1: custody of an asset is never granted to oneself (T80).
    if (auth.employeeId !== undefined && auth.employeeId === input.employeeId) {
      throw forbidden('SELF_ALLOCATION', 'You cannot allocate an asset to yourself');
    }
    return this.prisma.$transaction(async (transaction) => {
      const asset = await this.assignments.findAllocatableAsset(transaction, input.assetId);
      if (asset === null) {
        throw badRequest('INVALID_ASSET', 'The asset does not exist');
      }
      const employee = await this.assignments.findEmployee(transaction, input.employeeId);
      if (employee === null) {
        throw badRequest('INVALID_EMPLOYEE', 'The employee does not exist');
      }
      if (!employee.active) {
        throw conflict('EMPLOYEE_INACTIVE', 'Only an active employee can receive an asset');
      }
      if (asset.status !== 'AVAILABLE') {
        notAvailable();
      }
      if (!asset.categoryActive) {
        throw conflict('CATEGORY_INACTIVE', "The asset's category is inactive");
      }
      const settings = await this.assignments.approvalEnabled(transaction);
      assertAllocationDate(
        input.allocatedOn,
        todayInTimeZone(settings.timeZone, new Date()),
        dateOnly(asset.purchaseDate),
      );
      const status = initialAssignmentStatus(settings.enabled);
      // ALC-3, CC-01: fail closed rather than create an assignment nobody can approve.
      if (
        status === 'pending_approval' &&
        (employee.departmentId === null ||
          !(await this.assignments.hasEligibleApprover(transaction, {
            departmentId: employee.departmentId,
            permission: 'assignments.approve',
            recipientEmployeeId: employee.id,
          })))
      ) {
        throw conflict(
          'NO_APPROVER',
          "Approval is on, and nobody in this employee's department can approve the allocation",
        );
      }
      if (!(await this.assignments.moveAsset(transaction, asset.id, 'AVAILABLE', 'RESERVED'))) {
        notAvailable();
      }
      const created = await this.assignments.create(transaction, {
        assetId: asset.id,
        employeeId: employee.id,
        status: toDbAssignmentStatus(status),
        allocatedOn: new Date(`${input.allocatedOn}T00:00:00Z`),
        conditionAtAllocation: toDbCondition(input.condition),
        remarks: input.remarks,
        allocatedById: auth.userId,
      });
      await this.assignments.addAssetEvent(transaction, {
        assetId: asset.id,
        fromStatus: 'AVAILABLE',
        toStatus: 'RESERVED',
        reason: 'Allocated',
        actorId: auth.userId,
      });
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'assignment.create',
        entityType: 'assignment',
        entityId: created.id,
        outcome: 'SUCCESS',
        metadata: { assetId: asset.id, employeeId: employee.id, status },
        origin,
      });
      await this.notifications.notify(transaction, {
        type: 'ASSET_ALLOCATED',
        actorId: auth.userId,
        assetId: asset.id,
        entityType: 'assignment',
        entityId: created.id,
        employeeIds: [employee.id],
      });
      return created;
    }, SERIALIZABLE);
  }

  approve(
    auth: AuthContext,
    id: string,
    reason: string | null,
    origin: RequestOrigin,
  ): Promise<AssignmentRecord> {
    return this.step(auth, id, 'approve', origin, (now) => ({
      decidedById: auth.userId,
      decidedAt: now,
      decisionReason: reason,
    }));
  }

  reject(
    auth: AuthContext,
    id: string,
    reason: string,
    origin: RequestOrigin,
  ): Promise<AssignmentRecord> {
    return this.step(auth, id, 'reject', origin, (now) => ({
      decidedById: auth.userId,
      decidedAt: now,
      decisionReason: reason,
    }));
  }

  acknowledge(auth: AuthContext, id: string, origin: RequestOrigin): Promise<AssignmentRecord> {
    return this.step(auth, id, 'acknowledge', origin, (now) => ({ acknowledgedAt: now }));
  }

  cancel(
    auth: AuthContext,
    id: string,
    reason: string,
    origin: RequestOrigin,
  ): Promise<AssignmentRecord> {
    return this.step(auth, id, 'cancel', origin, (now) => ({
      cancelledById: auth.userId,
      cancelledAt: now,
      cancelReason: reason,
    }));
  }

  private step(
    auth: AuthContext,
    id: string,
    action: AssignmentAction,
    origin: RequestOrigin,
    fields: (now: Date) => AssignmentStepData,
  ): Promise<AssignmentRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.assignments.findById(id, transaction);
      if (current === null) {
        throw notFound('Assignment not found');
      }
      this.authorize(auth, current, action, origin);
      const to = nextAssignmentStatus(fromDbAssignmentStatus(current.status), action);
      const updated = await this.assignments.step(
        transaction,
        id,
        current.status,
        toDbAssignmentStatus(to),
        fields(new Date()),
      );
      if (updated === null) {
        throw conflict('INVALID_ASSIGNMENT_STATE', 'This assignment was changed by someone else');
      }
      await this.moveAsset(transaction, auth, current, action);
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: `assignment.${action}`,
        entityType: 'assignment',
        entityId: id,
        outcome: 'SUCCESS',
        metadata: {
          assetId: current.asset.id,
          fromStatus: current.status,
          toStatus: updated.status,
        },
        origin,
      });
      return updated;
    }, SERIALIZABLE);
  }

  /** The object checks of each action, after the guard checked the permission (CG §3.3). */
  private authorize(
    auth: AuthContext,
    assignment: AssignmentRecord,
    action: AssignmentAction,
    origin: RequestOrigin,
  ): void {
    if (action === 'approve' || action === 'reject') {
      // Only a manager of the assignee's department decides; others are told nothing exists.
      if (
        auth.departmentId === undefined ||
        assignment.employee.departmentId !== auth.departmentId
      ) {
        this.hidden(auth, assignment.id, origin);
      }
      if (auth.employeeId === assignment.employee.id) {
        throw forbidden('SELF_APPROVAL', 'You cannot decide on an allocation made to you');
      }
    }
    if (action === 'acknowledge') {
      if (auth.employeeId === undefined) {
        throw forbidden();
      }
      if (assignment.employee.id !== auth.employeeId) {
        this.hidden(auth, assignment.id, origin);
      }
    }
  }

  private hidden(auth: AuthContext, id: string, origin: RequestOrigin): never {
    this.logger.warn({
      event: 'authz.denied',
      traceId: origin.traceId,
      status: 404,
      code: 'NOT_FOUND',
      entityType: 'assignment',
      entityId: id,
      actorId: auth.userId,
    });
    throw notFound('Assignment not found');
  }

  private async moveAsset(
    database: DatabaseClient,
    auth: AuthContext,
    assignment: AssignmentRecord,
    action: AssignmentAction,
  ): Promise<void> {
    const target = assetStatusAfter(action);
    if (target === null) {
      return;
    }
    const to = toDbStatus(target);
    if (!(await this.assignments.moveAsset(database, assignment.asset.id, 'RESERVED', to))) {
      // The asset should be Reserved while the assignment is pending; anything else is a race.
      throw conflict('INVALID_ASSIGNMENT_STATE', 'The asset was changed by someone else');
    }
    await this.assignments.addAssetEvent(database, {
      assetId: assignment.asset.id,
      fromStatus: 'RESERVED',
      toStatus: to,
      reason:
        action === 'acknowledge'
          ? 'Acknowledged by the employee'
          : `Allocation ${action === 'reject' ? 'rejected' : 'cancelled'}`,
      actorId: auth.userId,
    });
  }
}
