import { Injectable } from '@nestjs/common';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type {
  AssetCondition,
  AssetStatus,
  MaintenancePriority,
  MaintenanceStatus,
} from '../generated/prisma/enums';
import { isInRepair } from './in-repair';
import { OPEN_MAINTENANCE_STATUSES } from './maintenance-rules';
import type { MaintenanceScope } from './maintenance-scope';

const REQUEST_SELECT = {
  id: true,
  issueDescription: true,
  priority: true,
  status: true,
  assignedToId: true,
  serviceProvider: true,
  repairCost: true,
  startDate: true,
  completionDate: true,
  priorAssetStatus: true,
  resolutionNotes: true,
  cancelReason: true,
  raisedById: true,
  createdAt: true,
  updatedAt: true,
  asset: {
    select: {
      id: true,
      assetTag: true,
      name: true,
      status: true,
      departmentId: true,
      assignments: {
        where: { status: 'ACTIVE' },
        select: { employee: { select: { departmentId: true } } },
      },
    },
  },
  assignedTo: { select: { id: true, email: true } },
  raisedBy: { select: { id: true, email: true } },
} satisfies Prisma.AssetMaintenanceRequestSelect;

export type MaintenanceRecord = Prisma.AssetMaintenanceRequestGetPayload<{
  select: typeof REQUEST_SELECT;
}>;

export interface MaintenanceListFilter extends PageRequest {
  readonly status: MaintenanceStatus | undefined;
  readonly priority: MaintenancePriority | undefined;
  readonly assetId: string | undefined;
  readonly assignedToId: string | undefined;
}

export interface ServiceableAsset {
  readonly id: string;
  readonly status: AssetStatus;
}

export interface MaintenanceEventRecord {
  readonly fromStatus: MaintenanceStatus | null;
  readonly toStatus: MaintenanceStatus;
  readonly note: string | null;
  readonly createdAt: Date;
  readonly actor: { readonly email: string };
}

export interface Technician {
  readonly id: string;
  readonly email: string;
  readonly fullName: string | null;
}

export type NewMaintenanceRequest = Pick<
  Prisma.AssetMaintenanceRequestUncheckedCreateInput,
  'assetId' | 'issueDescription' | 'priority' | 'status' | 'raisedById'
>;

/** The fields a workflow step writes besides the status. */
export type MaintenanceStepData = Pick<
  Prisma.AssetMaintenanceRequestUncheckedUpdateInput,
  | 'assignedToId'
  | 'startDate'
  | 'priorAssetStatus'
  | 'completionDate'
  | 'resolutionNotes'
  | 'repairCost'
  | 'serviceProvider'
  | 'cancelReason'
>;

export type MaintenanceDetails = Pick<
  Prisma.AssetMaintenanceRequestUncheckedUpdateInput,
  'priority' | 'serviceProvider' | 'repairCost'
>;

const WORKS_ON_MAINTENANCE = {
  isActive: true,
  userRoles: {
    some: {
      role: { rolePermissions: { some: { permission: { code: 'maintenance.work' } } } },
    },
  },
} satisfies Prisma.UserWhereInput;

export function maintenanceScopeWhere(
  scope: MaintenanceScope,
): Prisma.AssetMaintenanceRequestWhereInput {
  switch (scope.kind) {
    case 'all':
      return {};
    case 'department':
      return {
        OR: [
          { asset: { departmentId: scope.departmentId } },
          {
            asset: {
              assignments: {
                some: { status: 'ACTIVE', employee: { departmentId: scope.departmentId } },
              },
            },
          },
          { raisedById: scope.userId },
          { assignedToId: scope.userId },
        ],
      };
    case 'own':
      return { OR: [{ raisedById: scope.userId }, { assignedToId: scope.userId }] };
  }
}

/** The only code that reads or writes maintenance requests in the database. */
@Injectable()
export class MaintenanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    filter: MaintenanceListFilter,
    scope: MaintenanceScope,
  ): Promise<PageResult<MaintenanceRecord>> {
    const where: Prisma.AssetMaintenanceRequestWhereInput = {
      AND: [maintenanceScopeWhere(scope)],
      ...(filter.status === undefined ? {} : { status: filter.status }),
      ...(filter.priority === undefined ? {} : { priority: filter.priority }),
      ...(filter.assetId === undefined ? {} : { assetId: filter.assetId }),
      ...(filter.assignedToId === undefined ? {} : { assignedToId: filter.assignedToId }),
    };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.assetMaintenanceRequest.findMany({
        where,
        select: REQUEST_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.assetMaintenanceRequest.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(id: string, database: DatabaseClient = this.prisma): Promise<MaintenanceRecord | null> {
    return database.assetMaintenanceRequest.findUnique({ where: { id }, select: REQUEST_SELECT });
  }

  history(requestId: string): Promise<MaintenanceEventRecord[]> {
    return this.prisma.assetMaintenanceEvent.findMany({
      where: { requestId },
      select: {
        fromStatus: true,
        toStatus: true,
        note: true,
        createdAt: true,
        actor: { select: { email: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async technicians(): Promise<Technician[]> {
    const users = await this.prisma.user.findMany({
      where: WORKS_ON_MAINTENANCE,
      select: { id: true, email: true, employee: { select: { fullName: true } } },
      orderBy: { email: 'asc' },
    });
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      fullName: user.employee?.fullName ?? null,
    }));
  }

  /** MNT-6: an active user who holds `maintenance.work` through a role. */
  async isTechnician(database: DatabaseClient, userId: string): Promise<boolean> {
    const count = await database.user.count({ where: { id: userId, ...WORKS_ON_MAINTENANCE } });
    return count > 0;
  }

  findAsset(database: DatabaseClient, id: string): Promise<ServiceableAsset | null> {
    return database.asset.findUnique({ where: { id }, select: { id: true, status: true } });
  }

  /** The employee holding the asset through an active assignment, if any. */
  async holderOf(database: DatabaseClient, assetId: string): Promise<string | null> {
    const assignment = await database.assetAssignment.findFirst({
      where: { assetId, status: 'ACTIVE' },
      select: { employeeId: true },
    });
    return assignment?.employeeId ?? null;
  }

  async hasOpenRequest(database: DatabaseClient, assetId: string): Promise<boolean> {
    const count = await database.assetMaintenanceRequest.count({
      where: { assetId, status: { in: OPEN_MAINTENANCE_STATUSES } },
    });
    return count > 0;
  }

  isInRepair(database: DatabaseClient, assetId: string): Promise<boolean> {
    return isInRepair(database, assetId);
  }

  async timeZone(database: DatabaseClient): Promise<string> {
    const settings = await database.organizationSettings.findFirstOrThrow({
      select: { timeZone: true },
    });
    return settings.timeZone;
  }

  create(database: DatabaseClient, data: NewMaintenanceRequest): Promise<MaintenanceRecord> {
    return database.assetMaintenanceRequest.create({ data, select: REQUEST_SELECT });
  }

  /** Writes the step only if the request is still in the expected status and version. */
  async step(
    database: DatabaseClient,
    current: { id: string; status: MaintenanceStatus; updatedAt: Date },
    to: MaintenanceStatus,
    data: MaintenanceStepData,
  ): Promise<MaintenanceRecord | null> {
    const { count } = await database.assetMaintenanceRequest.updateMany({
      where: { id: current.id, status: current.status, updatedAt: current.updatedAt },
      data: { ...data, status: to },
    });
    return count === 0 ? null : this.findById(current.id, database);
  }

  async updateDetails(
    database: DatabaseClient,
    id: string,
    expectedUpdatedAt: Date,
    data: MaintenanceDetails,
  ): Promise<MaintenanceRecord | null> {
    const { count } = await database.assetMaintenanceRequest.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data,
    });
    return count === 0 ? null : this.findById(id, database);
  }

  async addEvent(
    database: DatabaseClient,
    event: {
      requestId: string;
      fromStatus: MaintenanceStatus | null;
      toStatus: MaintenanceStatus;
      note: string | null;
      actorId: string;
    },
  ): Promise<void> {
    await database.assetMaintenanceEvent.create({ data: event });
  }

  /** Moves the asset only if it is still in the expected status; false if it had moved on. */
  async moveAsset(
    database: DatabaseClient,
    assetId: string,
    from: AssetStatus,
    to: AssetStatus,
    condition?: AssetCondition,
  ): Promise<boolean> {
    const { count } = await database.asset.updateMany({
      where: { id: assetId, status: from },
      data: { status: to, ...(condition === undefined ? {} : { condition }) },
    });
    return count === 1;
  }

  async addAssetEvent(
    database: DatabaseClient,
    event: { assetId: string; from: AssetStatus; to: AssetStatus; reason: string; actorId: string },
  ): Promise<void> {
    await database.assetLifecycleEvent.create({
      data: {
        assetId: event.assetId,
        fromStatus: event.from,
        toStatus: event.to,
        reason: event.reason,
        actorId: event.actorId,
      },
    });
  }
}
