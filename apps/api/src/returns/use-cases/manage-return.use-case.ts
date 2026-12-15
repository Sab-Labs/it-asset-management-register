import { Injectable, Logger } from '@nestjs/common';
import { toDbCondition, toDbStatus } from '../../assets/asset-rules';
import type { AssetConditionCode } from '../../assets/asset-rules';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { AuditService } from '../../audit/audit.service';
import { NotificationService } from '../../notifications/notification.service';
import { badRequest, conflict, forbidden, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import {
  assertInspection,
  assertReturnDate,
  assetStatusForOutcome,
  fromDbReturnStatus,
  toDbOutcome,
} from '../return-rules';
import type { InspectionOutcomeCode } from '../return-rules';
import { ReturnRepository } from '../return.repository';
import type { ReturnRecord } from '../return.repository';
import { maintenanceInProgress } from '../../maintenance-requests/in-repair';

export interface ReturnInput {
  readonly assignmentId: string;
  readonly returnedOn: string;
  readonly condition: AssetConditionCode;
  readonly missingItems: string | null;
  readonly damageNotes: string | null;
  readonly remarks: string | null;
}

export interface InspectionInput {
  readonly outcome: InspectionOutcomeCode;
  readonly condition: AssetConditionCode;
  readonly notes: string | null;
}

const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;

function changedElsewhere(): never {
  throw conflict('INVALID_RETURN_STATE', 'This return was changed by someone else');
}

function selfReturn(): never {
  throw forbidden('SELF_RETURN', 'You cannot process or inspect the return of an asset you held');
}

/**
 * Returns and their inspection (REQ Module 7). Each step checks the action and the object, then
 * writes the return, the assignment, the asset, the lifecycle event and the audit row in one
 * serializable transaction (BR-15). State is re-checked by conditional updates (T86, T87).
 */
@Injectable()
export class ManageReturnUseCase {
  private readonly logger = new Logger(ManageReturnUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly returns: ReturnRepository,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  process(auth: AuthContext, input: ReturnInput, origin: RequestOrigin): Promise<ReturnRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const assignment = await this.returns.findAssignment(transaction, input.assignmentId);
      if (assignment === null) {
        throw badRequest('INVALID_ASSIGNMENT', 'The assignment does not exist');
      }
      // SOD-3: nobody signs off the return of an asset they hold (T85).
      if (auth.employeeId !== undefined && auth.employeeId === assignment.employeeId) {
        selfReturn();
      }
      if (assignment.status !== 'ACTIVE') {
        throw conflict('ASSIGNMENT_NOT_ACTIVE', 'Only an active assignment can be returned');
      }
      // TRF-2: the asset is promised to someone else until that transfer is settled.
      if (await this.returns.hasOpenTransfer(transaction, assignment.assetId)) {
        throw conflict('TRANSFER_PENDING', 'Cancel or finish the waiting transfer first');
      }
      if (await this.returns.isInRepair(transaction, assignment.assetId)) {
        maintenanceInProgress();
      }
      assertReturnDate(
        input.returnedOn,
        todayInTimeZone(await this.returns.timeZone(transaction), new Date()),
        assignment.allocatedOn.toISOString().slice(0, 10),
      );
      const moved =
        (await this.returns.closeAssignment(transaction, assignment.id)) &&
        (await this.returns.moveAsset(
          transaction,
          assignment.assetId,
          'ASSIGNED',
          'PENDING_INSPECTION',
          undefined,
        ));
      if (!moved) {
        throw conflict('ASSIGNMENT_NOT_ACTIVE', 'This assignment was changed by someone else');
      }
      const created = await this.returns.create(transaction, {
        assignmentId: assignment.id,
        returnedOn: new Date(`${input.returnedOn}T00:00:00Z`),
        conditionAtReturn: toDbCondition(input.condition),
        missingItems: input.missingItems,
        damageNotes: input.damageNotes,
        remarks: input.remarks,
        processedById: auth.userId,
      });
      await this.returns.addAssetEvent(transaction, {
        assetId: assignment.assetId,
        fromStatus: 'ASSIGNED',
        toStatus: 'PENDING_INSPECTION',
        reason: 'Returned',
        actorId: auth.userId,
      });
      // Ids and statuses only: the free-text notes stay in the return row (T89).
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'return.create',
        entityType: 'return',
        entityId: created.id,
        outcome: 'SUCCESS',
        metadata: { assignmentId: assignment.id, assetId: assignment.assetId },
        origin,
      });
      await this.notifications.notify(transaction, {
        type: 'ASSET_RETURNED',
        actorId: auth.userId,
        assetId: assignment.assetId,
        entityType: 'return',
        entityId: created.id,
        employeeIds: [assignment.employeeId],
      });
      return created;
    }, SERIALIZABLE);
  }

  inspect(
    auth: AuthContext,
    id: string,
    input: InspectionInput,
    origin: RequestOrigin,
  ): Promise<ReturnRecord> {
    return this.prisma.$transaction(async (transaction) => {
      assertInspection(input.outcome, input.notes);
      const current = await this.returns.findById(id, transaction);
      if (current === null) {
        throw notFound('Return not found');
      }
      // RET-4: the employee who returned the asset never clears it (T85).
      if (auth.employeeId !== undefined && auth.employeeId === current.assignment.employee.id) {
        selfReturn();
      }
      if (fromDbReturnStatus(current.status) !== 'pending_inspection') {
        throw conflict('INVALID_RETURN_STATE', 'This return has already been inspected');
      }
      const to = toDbStatus(assetStatusForOutcome(input.outcome));
      const updated = await this.returns.inspect(transaction, id, {
        inspectionOutcome: toDbOutcome(input.outcome),
        inspectionCondition: toDbCondition(input.condition),
        inspectionNotes: input.notes,
        inspectedById: auth.userId,
        inspectedAt: new Date(),
      });
      if (updated === null) {
        changedElsewhere();
      }
      const assetId = current.assignment.asset.id;
      const moved = await this.returns.moveAsset(
        transaction,
        assetId,
        'PENDING_INSPECTION',
        to,
        toDbCondition(input.condition),
      );
      if (!moved) {
        changedElsewhere();
      }
      await this.returns.addAssetEvent(transaction, {
        assetId,
        fromStatus: 'PENDING_INSPECTION',
        toStatus: to,
        reason: `Inspected after return: ${input.outcome}`,
        actorId: auth.userId,
      });
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'return.inspect',
        entityType: 'return',
        entityId: id,
        outcome: 'SUCCESS',
        metadata: { assetId, outcome: input.outcome },
        origin,
      });
      return updated;
    }, SERIALIZABLE);
  }

  /** RET-3: only the returning employee, once; it never blocks inspection. */
  acknowledge(auth: AuthContext, id: string, origin: RequestOrigin): Promise<ReturnRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.returns.findById(id, transaction);
      if (current === null) {
        throw notFound('Return not found');
      }
      if (auth.employeeId === undefined) {
        throw forbidden();
      }
      if (current.assignment.employee.id !== auth.employeeId) {
        this.logger.warn({
          event: 'authz.denied',
          traceId: origin.traceId,
          status: 404,
          code: 'NOT_FOUND',
          entityType: 'return',
          entityId: id,
          actorId: auth.userId,
        });
        throw notFound('Return not found');
      }
      const updated = await this.returns.acknowledge(transaction, id, new Date());
      if (updated === null) {
        throw conflict('ALREADY_ACKNOWLEDGED', 'You have already acknowledged this return');
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'return.acknowledge',
        entityType: 'return',
        entityId: id,
        outcome: 'SUCCESS',
        metadata: { assetId: current.assignment.asset.id },
        origin,
      });
      return updated;
    }, SERIALIZABLE);
  }
}
