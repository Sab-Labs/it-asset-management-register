import { Injectable, Logger } from '@nestjs/common';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { assertNotRetired } from '../../assets/asset-rules';
import { AuditService } from '../../audit/audit.service';
import { NotificationService } from '../../notifications/notification.service';
import { badRequest, conflict, forbidden, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { maintenanceInProgress } from '../../maintenance-requests/in-repair';
import {
  assertTransferDate,
  fromDbTransferStatus,
  initialTransferStatus,
  nextTransferStatus,
  toDbTransferKind,
  toDbTransferStatus,
  transferTarget,
} from '../transfer-rules';
import type { TransferAction, TransferKindCode, TransferTargetInput } from '../transfer-rules';
import { TransferRepository } from '../transfer.repository';
import type {
  NewTransfer,
  TransferableAsset,
  TransferRecord,
  TransferStepData,
} from '../transfer.repository';

export interface TransferInput extends TransferTargetInput {
  readonly assetId: string;
  readonly kind: TransferKindCode;
  readonly transferDate: string;
  readonly reason: string;
}

const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function changedByOthers(): never {
  throw conflict('INVALID_TRANSFER_STATE', 'This transfer was changed by someone else');
}

/**
 * Transfers between employees, departments and locations (REQ Module 8). Every step validates
 * the action and the object, then writes the transfer, the assignments, the asset, the lifecycle
 * event and the audit row in one serializable transaction. An employee transfer hands the asset
 * over only when the receiver acknowledges (TRF-2), so a rejected or cancelled one changes nothing.
 */
@Injectable()
export class ManageTransferUseCase {
  private readonly logger = new Logger(ManageTransferUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly transfers: TransferRepository,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async request(
    auth: AuthContext,
    input: TransferInput,
    origin: RequestOrigin,
  ): Promise<TransferRecord> {
    const target = transferTarget(input.kind, input);
    // SOD-1: custody of an asset is never granted to oneself (T90).
    if (input.kind === 'employee' && auth.employeeId === target) {
      throw forbidden('SELF_TRANSFER', 'You cannot transfer an asset to yourself');
    }
    return this.prisma.$transaction(async (transaction) => {
      const asset = await this.transfers.findAsset(transaction, input.assetId);
      if (asset === null) {
        throw badRequest('INVALID_ASSET', 'The asset does not exist');
      }
      assertNotRetired(asset.status);
      const settings = await this.transfers.settings(transaction);
      const today = todayInTimeZone(settings.timeZone, new Date());
      const data = await this.plan(transaction, auth, asset, input, target, today, settings);
      if (await this.transfers.hasOpenTransfer(transaction, asset.id)) {
        throw conflict('TRANSFER_PENDING', 'This asset already has a transfer waiting');
      }
      const created = await this.transfers.create(transaction, data);
      if (created.status === 'COMPLETED') {
        await this.transfers.placeAsset(
          transaction,
          asset.id,
          input.kind === 'department' ? { departmentId: target } : { locationId: target },
        );
        await this.transfers.addAssetEvent(transaction, {
          assetId: asset.id,
          status: asset.status,
          reason: `Moved to another ${input.kind}`,
          actorId: auth.userId,
        });
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'transfer.create',
        entityType: 'transfer',
        entityId: created.id,
        outcome: 'SUCCESS',
        metadata: {
          assetId: asset.id,
          kind: input.kind,
          status: fromDbTransferStatus(created.status),
        },
        origin,
      });
      await this.notifications.notify(transaction, {
        type: 'ASSET_TRANSFERRED',
        actorId: auth.userId,
        assetId: asset.id,
        entityType: 'transfer',
        entityId: created.id,
        employeeIds: [created.fromEmployeeId, created.toEmployeeId],
        includeHolder: true,
      });
      return created;
    }, SERIALIZABLE);
  }

  approve(
    auth: AuthContext,
    id: string,
    reason: string | null,
    origin: RequestOrigin,
  ): Promise<TransferRecord> {
    return this.step(auth, id, 'approve', origin, (_transaction, _transfer, now) =>
      Promise.resolve({
        decidedById: auth.userId,
        decidedAt: now,
        decisionReason: reason,
      }),
    );
  }

  reject(
    auth: AuthContext,
    id: string,
    reason: string,
    origin: RequestOrigin,
  ): Promise<TransferRecord> {
    return this.step(auth, id, 'reject', origin, (_transaction, _transfer, now) =>
      Promise.resolve({
        decidedById: auth.userId,
        decidedAt: now,
        decisionReason: reason,
      }),
    );
  }

  cancel(
    auth: AuthContext,
    id: string,
    reason: string,
    origin: RequestOrigin,
  ): Promise<TransferRecord> {
    return this.step(auth, id, 'cancel', origin, (_transaction, _transfer, now) =>
      Promise.resolve({
        cancelledById: auth.userId,
        cancelledAt: now,
        cancelReason: reason,
      }),
    );
  }

  /** TRF-2: the holder's assignment closes and the receiver's opens in the same transaction. */
  acknowledge(auth: AuthContext, id: string, origin: RequestOrigin): Promise<TransferRecord> {
    return this.step(auth, id, 'acknowledge', origin, async (transaction, transfer, now) => {
      if (transfer.fromAssignmentId === null || transfer.toEmployeeId === null) {
        changedByOthers();
      }
      if (await this.transfers.isInRepair(transaction, transfer.asset.id)) {
        maintenanceInProgress();
      }
      if (!(await this.transfers.closeAssignment(transaction, transfer.fromAssignmentId))) {
        changedByOthers();
      }
      const holding = await this.transfers.createAssignment(transaction, {
        assetId: transfer.asset.id,
        employeeId: transfer.toEmployeeId,
        allocatedOn: transfer.transferDate,
        condition: transfer.asset.condition,
        allocatedById: auth.userId,
        acknowledgedAt: now,
      });
      return { acknowledgedAt: now, completedAt: now, toAssignmentId: holding.id };
    });
  }

  /** Checks the target and the asset for a new transfer, and builds its row. */
  private async plan(
    database: DatabaseClient,
    auth: AuthContext,
    asset: TransferableAsset,
    input: TransferInput,
    target: string,
    today: string,
    settings: { approvalEnabled: boolean },
  ): Promise<NewTransfer> {
    const base = {
      assetId: asset.id,
      kind: toDbTransferKind(input.kind),
      transferDate: new Date(`${input.transferDate}T00:00:00Z`),
      reason: input.reason,
      requestedById: auth.userId,
    };
    if (input.kind === 'employee') {
      const employee = await this.transfers.findEmployee(database, target);
      if (employee === null) {
        throw badRequest('INVALID_EMPLOYEE', 'The employee does not exist');
      }
      const holding = await this.transfers.findHolding(database, asset.id);
      if (holding === null) {
        throw conflict(
          'ASSET_NOT_HELD',
          'Only an asset someone holds can move to another employee',
        );
      }
      if (await this.transfers.isInRepair(database, asset.id)) {
        maintenanceInProgress();
      }
      if (holding.employeeId === employee.id) {
        throw badRequest('SAME_HOLDER', 'This employee already holds the asset');
      }
      if (!employee.active) {
        throw conflict('EMPLOYEE_INACTIVE', 'Only an active employee can receive an asset');
      }
      assertTransferDate(input.transferDate, today, dateOnly(holding.allocatedOn));
      const status = initialTransferStatus(
        'employee',
        settings.approvalEnabled,
        holding.employeeDepartmentId,
        employee.departmentId,
      );
      // Fail closed rather than create a transfer nobody can approve (as ALC-3; CC-01).
      if (
        status === 'pending_approval' &&
        (employee.departmentId === null ||
          !(await this.transfers.hasEligibleApprover(database, {
            departmentId: employee.departmentId,
            permission: 'transfers.approve',
            recipientEmployeeId: employee.id,
          })))
      ) {
        throw conflict(
          'NO_APPROVER',
          "Approval is on, and nobody in the receiving employee's department can approve the transfer",
        );
      }
      return {
        ...base,
        status: toDbTransferStatus(status),
        fromAssignmentId: holding.assignmentId,
        fromEmployeeId: holding.employeeId,
        toEmployeeId: employee.id,
        fromDepartmentId: holding.employeeDepartmentId,
        toDepartmentId: employee.departmentId,
      };
    }
    const completed = { ...base, status: toDbTransferStatus('completed'), completedAt: new Date() };
    if (input.kind === 'department') {
      const department = await this.transfers.findDepartment(database, target);
      if (department === null || !department.active) {
        throw badRequest('INVALID_DEPARTMENT', 'Choose an active department');
      }
      // TRF-1: a held asset's department follows its holder.
      if (await this.transfers.hasOpenAssignment(database, asset.id)) {
        throw conflict(
          'TRANSFER_FOLLOWS_HOLDER',
          "A held asset belongs to its holder's department; transfer it to another employee instead",
        );
      }
      if (asset.departmentId === department.id) {
        throw badRequest('SAME_DEPARTMENT', 'The asset is already in this department');
      }
      assertTransferDate(input.transferDate, today, null);
      return {
        ...completed,
        fromDepartmentId: asset.departmentId,
        toDepartmentId: department.id,
      };
    }
    const location = await this.transfers.findLocation(database, target);
    if (location === null || !location.active) {
      throw badRequest('INVALID_LOCATION', 'Choose an active location');
    }
    if (asset.locationId === location.id) {
      throw badRequest('SAME_LOCATION', 'The asset is already at this location');
    }
    assertTransferDate(input.transferDate, today, null);
    return { ...completed, fromLocationId: asset.locationId, toLocationId: location.id };
  }

  private step(
    auth: AuthContext,
    id: string,
    action: TransferAction,
    origin: RequestOrigin,
    fields: (
      transaction: DatabaseClient,
      transfer: TransferRecord,
      now: Date,
    ) => Promise<TransferStepData>,
  ): Promise<TransferRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.transfers.findById(id, transaction);
      if (current === null) {
        throw notFound('Transfer not found');
      }
      this.authorize(auth, current, action, origin);
      const to = nextTransferStatus(fromDbTransferStatus(current.status), action);
      const data = await fields(transaction, current, new Date());
      const updated = await this.transfers.step(
        transaction,
        id,
        current.status,
        toDbTransferStatus(to),
        data,
      );
      if (updated === null) {
        changedByOthers();
      }
      if (action === 'acknowledge') {
        // FUN-19: the asset's department follows its new holder.
        await this.transfers.placeAsset(transaction, current.asset.id, {
          departmentId: current.toDepartmentId,
        });
        await this.transfers.addAssetEvent(transaction, {
          assetId: current.asset.id,
          status: 'ASSIGNED',
          reason: 'Transferred to another employee',
          actorId: auth.userId,
        });
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: `transfer.${action}`,
        entityType: 'transfer',
        entityId: id,
        outcome: 'SUCCESS',
        metadata: {
          assetId: current.asset.id,
          fromStatus: fromDbTransferStatus(current.status),
          toStatus: to,
        },
        origin,
      });
      return updated;
    }, SERIALIZABLE);
  }

  /** The object checks of each action, after the guard checked the permission (CG §3.3). */
  private authorize(
    auth: AuthContext,
    transfer: TransferRecord,
    action: TransferAction,
    origin: RequestOrigin,
  ): void {
    if (action === 'approve' || action === 'reject') {
      // Only the manager of the receiving department decides; others are told nothing exists.
      if (auth.departmentId === undefined || transfer.toDepartmentId !== auth.departmentId) {
        this.hidden(auth, transfer.id, origin);
      }
      // SOD-2 (T90).
      if (auth.employeeId !== undefined && auth.employeeId === transfer.toEmployeeId) {
        throw forbidden('SELF_APPROVAL', 'You cannot decide on a transfer to you');
      }
    }
    if (action === 'acknowledge') {
      if (auth.employeeId === undefined) {
        throw forbidden();
      }
      if (transfer.toEmployeeId !== auth.employeeId) {
        this.hidden(auth, transfer.id, origin);
      }
    }
  }

  private hidden(auth: AuthContext, id: string, origin: RequestOrigin): never {
    this.logger.warn({
      event: 'authz.denied',
      traceId: origin.traceId,
      status: 404,
      code: 'NOT_FOUND',
      entityType: 'transfer',
      entityId: id,
      actorId: auth.userId,
    });
    throw notFound('Transfer not found');
  }
}
