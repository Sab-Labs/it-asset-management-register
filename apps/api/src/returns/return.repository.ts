import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import type {
  AssetCondition,
  AssetStatus,
  AssignmentStatus,
  InspectionOutcome,
  ReturnStatus,
} from '../generated/prisma/enums';
import type { AssignmentScope } from '../assignments/assignment-scope';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import { isInRepair } from '../maintenance-requests/in-repair';

const RETURN_SELECT = {
  id: true,
  status: true,
  returnedOn: true,
  conditionAtReturn: true,
  missingItems: true,
  damageNotes: true,
  remarks: true,
  processedAt: true,
  inspectionOutcome: true,
  inspectionCondition: true,
  inspectionNotes: true,
  inspectedAt: true,
  acknowledgedAt: true,
  updatedAt: true,
  assignment: {
    select: {
      id: true,
      asset: { select: { id: true, assetTag: true, name: true } },
      employee: { select: { id: true, employeeCode: true, fullName: true, departmentId: true } },
    },
  },
  processedBy: { select: { email: true } },
  inspectedBy: { select: { email: true } },
} satisfies Prisma.AssetReturnSelect;

export type ReturnRecord = Prisma.AssetReturnGetPayload<{ select: typeof RETURN_SELECT }>;

export interface ReturnListFilter extends PageRequest {
  readonly status: ReturnStatus | undefined;
  readonly employeeId: string | undefined;
  readonly assetId: string | undefined;
}

/** What processing a return needs to know about the assignment, read inside the transaction. */
export interface ReturnableAssignment {
  readonly id: string;
  readonly status: AssignmentStatus;
  readonly assetId: string;
  readonly employeeId: string;
  readonly allocatedOn: Date;
}

export interface NewReturn {
  readonly assignmentId: string;
  readonly returnedOn: Date;
  readonly conditionAtReturn: AssetCondition;
  readonly missingItems: string | null;
  readonly damageNotes: string | null;
  readonly remarks: string | null;
  readonly processedById: string;
}

export interface Inspection {
  readonly inspectionOutcome: InspectionOutcome;
  readonly inspectionCondition: AssetCondition;
  readonly inspectionNotes: string | null;
  readonly inspectedById: string;
  readonly inspectedAt: Date;
}

function scopeWhere(scope: AssignmentScope): Prisma.AssetReturnWhereInput {
  switch (scope.kind) {
    case 'all':
      return {};
    case 'department':
      return { assignment: { employee: { departmentId: scope.departmentId } } };
    case 'own':
      return { assignment: { employeeId: scope.employeeId } };
  }
}

@Injectable()
export class ReturnRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: ReturnListFilter, scope: AssignmentScope): Promise<PageResult<ReturnRecord>> {
    const assignment: Prisma.AssetAssignmentWhereInput = {
      ...(filter.employeeId === undefined ? {} : { employeeId: filter.employeeId }),
      ...(filter.assetId === undefined ? {} : { assetId: filter.assetId }),
    };
    const where: Prisma.AssetReturnWhereInput = {
      AND: [scopeWhere(scope), { assignment }],
      ...(filter.status === undefined ? {} : { status: filter.status }),
    };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.assetReturn.findMany({
        where,
        select: RETURN_SELECT,
        orderBy: [{ processedAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.assetReturn.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(id: string, database: DatabaseClient = this.prisma): Promise<ReturnRecord | null> {
    return database.assetReturn.findUnique({ where: { id }, select: RETURN_SELECT });
  }

  findAssignment(database: DatabaseClient, id: string): Promise<ReturnableAssignment | null> {
    return database.assetAssignment.findUnique({
      where: { id },
      select: { id: true, status: true, assetId: true, employeeId: true, allocatedOn: true },
    });
  }

  async timeZone(database: DatabaseClient): Promise<string> {
    const settings = await database.organizationSettings.findFirstOrThrow({
      select: { timeZone: true },
    });
    return settings.timeZone;
  }

  /** Closes the assignment only if it is still active; false if someone got there first. */
  /** MNT-3: work on the asset is under way. */
  isInRepair(database: DatabaseClient, assetId: string): Promise<boolean> {
    return isInRepair(database, assetId);
  }

  async hasOpenTransfer(database: DatabaseClient, assetId: string): Promise<boolean> {
    const count = await database.assetTransfer.count({
      where: { assetId, status: { in: ['PENDING_APPROVAL', 'PENDING_ACKNOWLEDGEMENT'] } },
    });
    return count > 0;
  }

  async closeAssignment(database: DatabaseClient, id: string): Promise<boolean> {
    const { count } = await database.assetAssignment.updateMany({
      where: { id, status: 'ACTIVE' },
      data: { status: 'RETURNED' },
    });
    return count === 1;
  }

  /** Moves the asset only if it is still in the expected status (T86). */
  async moveAsset(
    database: DatabaseClient,
    assetId: string,
    from: AssetStatus,
    to: AssetStatus,
    condition: AssetCondition | undefined,
  ): Promise<boolean> {
    const { count } = await database.asset.updateMany({
      where: { id: assetId, status: from },
      data: { status: to, ...(condition === undefined ? {} : { condition }) },
    });
    return count === 1;
  }

  async addAssetEvent(
    database: DatabaseClient,
    event: {
      assetId: string;
      fromStatus: AssetStatus;
      toStatus: AssetStatus;
      reason: string;
      actorId: string;
    },
  ): Promise<void> {
    await database.assetLifecycleEvent.create({ data: event });
  }

  create(database: DatabaseClient, data: NewReturn): Promise<ReturnRecord> {
    return database.assetReturn.create({
      data: { ...data, status: 'PENDING_INSPECTION' },
      select: RETURN_SELECT,
    });
  }

  /** Records the inspection only if the return still awaits one (T86). */
  async inspect(
    database: DatabaseClient,
    id: string,
    inspection: Inspection,
  ): Promise<ReturnRecord | null> {
    const { count } = await database.assetReturn.updateMany({
      where: { id, status: 'PENDING_INSPECTION' },
      data: { ...inspection, status: 'COMPLETED' },
    });
    return count === 0 ? null : this.findById(id, database);
  }

  /** Records the acknowledgement only once (RET-3). */
  async acknowledge(database: DatabaseClient, id: string, at: Date): Promise<ReturnRecord | null> {
    const { count } = await database.assetReturn.updateMany({
      where: { id, acknowledgedAt: null },
      data: { acknowledgedAt: at },
    });
    return count === 0 ? null : this.findById(id, database);
  }
}
