import { Injectable } from '@nestjs/common';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { fromDbStatus } from '../../assets/asset-rules';
import { AssetQueriesUseCase } from '../../assets/use-cases/manage-asset.use-case';
import { AuditService } from '../../audit/audit.service';
import { NotificationService } from '../../notifications/notification.service';
import { conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale } from '../../common/master-data';
import { PrismaService } from '../../database/prisma.service';
import {
  assertDisposalDate,
  assertRetirable,
  assertRetirementDate,
  currentStage,
  fromDbDisposalMethod,
  lifecycleStages,
  toDbDisposalMethod,
} from '../retirement-rules';
import type { DisposalMethodCode, LifecycleStage, StageReached } from '../retirement-rules';
import { RetirementRepository } from '../retirement.repository';
import type { DisposalData, RetirementRecord } from '../retirement.repository';

const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;
const MAINTENANCE_CANCEL_REASON = 'Asset retired';

export interface DisposalInput {
  readonly disposalMethod: DisposalMethodCode | null;
  readonly disposalDate: string | null;
  readonly disposalValue: string | null;
}

export interface RetireInput extends DisposalInput {
  readonly reason: string;
  readonly retirementDate: string;
  readonly notes: string | null;
}

/** Disposal fields in audit order; values never reach the audit log (T119). */
const DISPOSAL_FIELDS = ['disposalMethod', 'disposalDate', 'disposalValue'] as const;

function toDate(value: string | null): Date | null {
  return value === null ? null : new Date(`${value}T00:00:00.000Z`);
}

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

function cents(value: string | null): string | null {
  return value === null ? null : Number(value).toFixed(2);
}

function toDisposalData(input: DisposalInput): DisposalData {
  return {
    disposalMethod: toDbDisposalMethod(input.disposalMethod),
    disposalDate: toDate(input.disposalDate),
    disposalValue: input.disposalValue,
  };
}

function assetHeld(): never {
  throw conflict('ASSET_HELD', 'Return the asset before retiring it');
}

function staleRetirement(): never {
  throw conflict(
    'STALE_UPDATE',
    'This retirement was changed by someone else. Reload and try again',
  );
}

@Injectable()
export class ManageRetirementUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly retirements: RetirementRepository,
    private readonly assets: AssetQueriesUseCase,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  /**
   * FUN-22, BR-34 to BR-36: the status change, its lifecycle row, the closed return, the
   * cancelled repair, the retirement record and the audit row commit together or not at all.
   */
  async retire(
    auth: AuthContext,
    assetId: string,
    input: RetireInput,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<RetirementRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const asset = await this.retirements.findAsset(transaction, assetId);
      if (asset === null) {
        throw notFound('Asset not found');
      }
      const fromStatus = fromDbStatus(asset.status);
      assertRetirable(fromStatus);
      if (await this.retirements.hasOpenAssignment(transaction, assetId)) {
        assetHeld();
      }
      assertNotStale(asset, expectedUpdatedAt, 'asset');
      const today = todayInTimeZone(await this.retirements.timeZone(transaction), new Date());
      assertRetirementDate(input.retirementDate, today);
      assertDisposalDate(input.disposalDate, input.retirementDate, today);

      if (!(await this.retirements.markRetired(transaction, assetId, asset.updatedAt))) {
        throw conflict(
          'STALE_UPDATE',
          'This asset was changed by someone else. Reload and try again',
        );
      }
      await this.retirements.addAssetEvent(transaction, {
        assetId,
        fromStatus: asset.status,
        reason: `Retired: ${input.reason}`,
        actorId: auth.userId,
      });

      const waiting = await this.retirements.findWaitingReturn(transaction, assetId);
      if (waiting !== null) {
        await this.retirements.closeReturn(
          transaction,
          waiting.id,
          waiting.conditionAtReturn,
          auth.userId,
        );
      }
      const repair = await this.retirements.findOpenMaintenance(transaction, assetId);
      if (repair !== null) {
        await this.retirements.cancelMaintenance(
          transaction,
          repair,
          MAINTENANCE_CANCEL_REASON,
          auth.userId,
        );
      }

      const created = await this.retirements.create(transaction, {
        assetId,
        reason: input.reason,
        retirementDate: new Date(`${input.retirementDate}T00:00:00.000Z`),
        notes: input.notes,
        retiredById: auth.userId,
        ...toDisposalData(input),
      });
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'asset.retire',
        entityType: 'asset',
        entityId: assetId,
        outcome: 'SUCCESS',
        metadata: {
          fromStatus,
          disposalRecorded: DISPOSAL_FIELDS.some((field) => input[field] !== null),
          closedReturnId: waiting?.id ?? null,
          cancelledMaintenanceRequestId: repair?.id ?? null,
        },
        origin,
      });
      // A held asset cannot be retired, so no employee is affected: Asset Managers (NOT-2).
      await this.notifications.notify(transaction, {
        type: 'ASSET_RETIRED',
        actorId: auth.userId,
        assetId,
        entityType: 'asset',
        entityId: assetId,
        employeeIds: [],
      });
      return created;
    }, SERIALIZABLE);
  }

  /** RTR-2: disposal is often settled weeks after retirement. */
  async updateDisposal(
    auth: AuthContext,
    assetId: string,
    input: DisposalInput,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<RetirementRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.retirements.findByAsset(assetId, transaction);
      if (current === null) {
        throw notFound('Retirement not found');
      }
      assertNotStale(current, expectedUpdatedAt, 'retirement');
      const today = todayInTimeZone(await this.retirements.timeZone(transaction), new Date());
      assertDisposalDate(
        input.disposalDate,
        current.retirementDate.toISOString().slice(0, 10),
        today,
      );

      const before: Record<(typeof DISPOSAL_FIELDS)[number], string | null> = {
        disposalMethod: fromDbDisposalMethod(current.disposalMethod),
        disposalDate: dateOnly(current.disposalDate),
        disposalValue: current.disposalValue === null ? null : current.disposalValue.toFixed(2),
      };
      const after = { ...input, disposalValue: cents(input.disposalValue) };
      const changedFields = DISPOSAL_FIELDS.filter((field) => before[field] !== after[field]);
      if (changedFields.length === 0) {
        return current;
      }
      const updated = await this.retirements.updateDisposal(
        transaction,
        assetId,
        toDisposalData(input),
        current.updatedAt,
      );
      if (updated === null) {
        staleRetirement();
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'asset.disposal',
        entityType: 'asset',
        entityId: assetId,
        outcome: 'SUCCESS',
        metadata: { changedFields: [...changedFields] },
        origin,
      });
      return updated;
    }, SERIALIZABLE);
  }

  /** The asset read scope applies first, so a hidden asset's retirement is also hidden (T118). */
  async get(auth: AuthContext, assetId: string, origin: RequestOrigin): Promise<RetirementRecord> {
    await this.assets.getById(auth, assetId, origin);
    const retirement = await this.retirements.findByAsset(assetId);
    if (retirement === null) {
      throw notFound('Retirement not found');
    }
    return retirement;
  }

  /** RTR-4: stages derived from the status history on read; nothing is stored. */
  async lifecycle(
    auth: AuthContext,
    assetId: string,
    origin: RequestOrigin,
  ): Promise<{ currentStage: LifecycleStage | null; stages: readonly StageReached[] }> {
    const asset = await this.assets.getById(auth, assetId, origin);
    const events = await this.retirements.lifecycleEvents(assetId);
    return {
      currentStage: currentStage(fromDbStatus(asset.status)),
      stages: lifecycleStages({
        purchaseDate: asset.purchaseDate,
        registeredAt: asset.createdAt,
        events: events.map((event) => ({
          fromStatus: event.fromStatus === null ? null : fromDbStatus(event.fromStatus),
          toStatus: fromDbStatus(event.toStatus),
          at: event.createdAt,
        })),
      }),
    };
  }
}
