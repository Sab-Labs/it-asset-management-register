import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import type {
  AssetCondition,
  AssetStatus,
  DisposalMethod,
  MaintenanceStatus,
} from '../generated/prisma/enums';
import { OPEN_MAINTENANCE_STATUSES } from '../maintenance-requests/maintenance-rules';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';

const RETIREMENT_SELECT = {
  assetId: true,
  reason: true,
  retirementDate: true,
  disposalMethod: true,
  disposalDate: true,
  disposalValue: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  retiredBy: { select: { email: true } },
} satisfies Prisma.AssetRetirementSelect;

export type RetirementRecord = Prisma.AssetRetirementGetPayload<{
  select: typeof RETIREMENT_SELECT;
}>;

export interface RetirableAsset {
  readonly id: string;
  readonly status: AssetStatus;
  readonly updatedAt: Date;
}

export interface DisposalData {
  readonly disposalMethod: DisposalMethod | null;
  readonly disposalDate: Date | null;
  readonly disposalValue: string | null;
}

export interface NewRetirement extends DisposalData {
  readonly assetId: string;
  readonly reason: string;
  readonly retirementDate: Date;
  readonly notes: string | null;
  readonly retiredById: string;
}

/** Statuses a retirement may start from (FUN-22); held and retired assets are refused first. */
const RETIRABLE: AssetStatus[] = ['AVAILABLE', 'PENDING_INSPECTION', 'MAINTENANCE', 'LOST'];

@Injectable()
export class RetirementRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAsset(database: DatabaseClient, id: string): Promise<RetirableAsset | null> {
    return database.asset.findUnique({
      where: { id },
      select: { id: true, status: true, updatedAt: true },
    });
  }

  /**
   * BR-36, H-01: someone holds or is about to receive the asset. Read in the retirement's own
   * transaction, because a held asset in repair shows Maintenance, not Assigned.
   */
  async hasOpenAssignment(database: DatabaseClient, assetId: string): Promise<boolean> {
    const count = await database.assetAssignment.count({
      where: { assetId, status: { in: ['PENDING_APPROVAL', 'PENDING_ACKNOWLEDGEMENT', 'ACTIVE'] } },
    });
    return count > 0;
  }

  async timeZone(database: DatabaseClient): Promise<string> {
    const settings = await database.organizationSettings.findFirstOrThrow({
      select: { timeZone: true },
    });
    return settings.timeZone;
  }

  /** Conditional on the copy the caller saw and on a retirable status, so races lose (T117). */
  async markRetired(
    database: DatabaseClient,
    id: string,
    expectedUpdatedAt: Date,
  ): Promise<boolean> {
    const { count } = await database.asset.updateMany({
      where: { id, updatedAt: expectedUpdatedAt, status: { in: RETIRABLE } },
      data: { status: 'RETIRED' },
    });
    return count === 1;
  }

  async addAssetEvent(
    database: DatabaseClient,
    event: { assetId: string; fromStatus: AssetStatus; reason: string; actorId: string },
  ): Promise<void> {
    await database.assetLifecycleEvent.create({ data: { ...event, toStatus: 'RETIRED' } });
  }

  findWaitingReturn(
    database: DatabaseClient,
    assetId: string,
  ): Promise<{ id: string; conditionAtReturn: AssetCondition } | null> {
    return database.assetReturn.findFirst({
      where: { status: 'PENDING_INSPECTION', assignment: { assetId } },
      select: { id: true, conditionAtReturn: true },
    });
  }

  /** RTR-1: the waiting return is completed with the outcome Retired and the condition reported at return. */
  async closeReturn(
    database: DatabaseClient,
    returnId: string,
    condition: AssetCondition,
    actorId: string,
  ): Promise<boolean> {
    const { count } = await database.assetReturn.updateMany({
      where: { id: returnId, status: 'PENDING_INSPECTION' },
      data: {
        status: 'COMPLETED',
        inspectionOutcome: 'RETIRED',
        inspectionCondition: condition,
        inspectedById: actorId,
        inspectedAt: new Date(),
      },
    });
    return count === 1;
  }

  findOpenMaintenance(
    database: DatabaseClient,
    assetId: string,
  ): Promise<{ id: string; status: MaintenanceStatus } | null> {
    return database.assetMaintenanceRequest.findFirst({
      where: { assetId, status: { in: OPEN_MAINTENANCE_STATUSES } },
      select: { id: true, status: true },
    });
  }

  /** RTR-5: an open request cannot continue on a retired asset. */
  async cancelMaintenance(
    database: DatabaseClient,
    request: { id: string; status: MaintenanceStatus },
    reason: string,
    actorId: string,
  ): Promise<boolean> {
    const { count } = await database.assetMaintenanceRequest.updateMany({
      where: { id: request.id, status: request.status },
      data: { status: 'CANCELLED', cancelReason: reason },
    });
    if (count === 1) {
      await database.assetMaintenanceEvent.create({
        data: {
          requestId: request.id,
          fromStatus: request.status,
          toStatus: 'CANCELLED',
          note: reason,
          actorId,
        },
      });
    }
    return count === 1;
  }

  create(database: DatabaseClient, data: NewRetirement): Promise<RetirementRecord> {
    return database.assetRetirement.create({ data, select: RETIREMENT_SELECT });
  }

  findByAsset(
    assetId: string,
    database: DatabaseClient = this.prisma,
  ): Promise<RetirementRecord | null> {
    return database.assetRetirement.findUnique({
      where: { assetId },
      select: RETIREMENT_SELECT,
    });
  }

  async updateDisposal(
    database: DatabaseClient,
    assetId: string,
    data: DisposalData,
    expectedUpdatedAt: Date,
  ): Promise<RetirementRecord | null> {
    const { count } = await database.assetRetirement.updateMany({
      where: { assetId, updatedAt: expectedUpdatedAt },
      data,
    });
    return count === 0 ? null : this.findByAsset(assetId, database);
  }

  lifecycleEvents(
    assetId: string,
  ): Promise<{ fromStatus: AssetStatus | null; toStatus: AssetStatus; createdAt: Date }[]> {
    return this.prisma.assetLifecycleEvent.findMany({
      where: { assetId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { fromStatus: true, toStatus: true, createdAt: true },
    });
  }
}
