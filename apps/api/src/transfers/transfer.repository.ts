import { Injectable } from '@nestjs/common';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type {
  AssetCondition,
  AssetStatus,
  TransferKind,
  TransferStatus,
} from '../generated/prisma/enums';
import { hasEligibleApprover } from '../assignments/eligible-approvers';
import type { ApproverQuery } from '../assignments/eligible-approvers';
import { isInRepair } from '../maintenance-requests/in-repair';
import { OPEN_TRANSFER_STATUSES } from './transfer-rules';
import type { TransferScope } from './transfer-scope';

const EMPLOYEE_SELECT = {
  select: { id: true, employeeCode: true, fullName: true, departmentId: true },
} as const;
const PLACE_SELECT = { select: { id: true, code: true, name: true } } as const;

const TRANSFER_SELECT = {
  id: true,
  kind: true,
  status: true,
  transferDate: true,
  reason: true,
  requestedAt: true,
  decidedAt: true,
  decisionReason: true,
  acknowledgedAt: true,
  cancelledAt: true,
  cancelReason: true,
  completedAt: true,
  updatedAt: true,
  fromAssignmentId: true,
  toAssignmentId: true,
  fromEmployeeId: true,
  toEmployeeId: true,
  fromDepartmentId: true,
  toDepartmentId: true,
  asset: { select: { id: true, assetTag: true, name: true, condition: true } },
  fromEmployee: EMPLOYEE_SELECT,
  toEmployee: EMPLOYEE_SELECT,
  fromDepartment: PLACE_SELECT,
  toDepartment: PLACE_SELECT,
  fromLocation: PLACE_SELECT,
  toLocation: PLACE_SELECT,
  requestedBy: { select: { email: true } },
  decidedBy: { select: { email: true } },
  cancelledBy: { select: { email: true } },
} satisfies Prisma.AssetTransferSelect;

export type TransferRecord = Prisma.AssetTransferGetPayload<{ select: typeof TRANSFER_SELECT }>;

export interface TransferListFilter extends PageRequest {
  readonly status: TransferStatus | undefined;
  readonly kind: TransferKind | undefined;
  readonly assetId: string | undefined;
  readonly employeeId: string | undefined;
}

/** What a transfer request needs to know about the asset, read inside the transaction. */
export interface TransferableAsset {
  readonly id: string;
  readonly status: AssetStatus;
  readonly condition: AssetCondition;
  readonly departmentId: string | null;
  readonly locationId: string | null;
}

/** The asset's active assignment: who holds it now, and since when. */
export interface CurrentHolding {
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly employeeDepartmentId: string | null;
  readonly allocatedOn: Date;
}

export interface ActiveRecord {
  readonly id: string;
  readonly active: boolean;
}

export interface TransferEmployee extends ActiveRecord {
  readonly departmentId: string | null;
}

export type NewTransfer = Pick<
  Prisma.AssetTransferUncheckedCreateInput,
  | 'assetId'
  | 'kind'
  | 'status'
  | 'transferDate'
  | 'reason'
  | 'fromAssignmentId'
  | 'fromEmployeeId'
  | 'toEmployeeId'
  | 'fromDepartmentId'
  | 'toDepartmentId'
  | 'fromLocationId'
  | 'toLocationId'
  | 'requestedById'
  | 'completedAt'
>;

/** The fields a workflow step writes besides the status. */
export type TransferStepData = Pick<
  Prisma.AssetTransferUncheckedUpdateInput,
  | 'decidedById'
  | 'decidedAt'
  | 'decisionReason'
  | 'acknowledgedAt'
  | 'cancelledById'
  | 'cancelledAt'
  | 'cancelReason'
  | 'completedAt'
  | 'toAssignmentId'
>;

export interface NewHolding {
  readonly assetId: string;
  readonly employeeId: string;
  readonly allocatedOn: Date;
  readonly condition: AssetCondition;
  readonly allocatedById: string;
  readonly acknowledgedAt: Date;
}

function scopeWhere(scope: TransferScope): Prisma.AssetTransferWhereInput {
  switch (scope.kind) {
    case 'all':
      return {};
    case 'department':
      return {
        OR: [{ fromDepartmentId: scope.departmentId }, { toDepartmentId: scope.departmentId }],
      };
    case 'own':
      return { OR: [{ fromEmployeeId: scope.employeeId }, { toEmployeeId: scope.employeeId }] };
  }
}

@Injectable()
export class TransferRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    filter: TransferListFilter,
    scope: TransferScope,
  ): Promise<PageResult<TransferRecord>> {
    const where: Prisma.AssetTransferWhereInput = {
      AND: [
        scopeWhere(scope),
        filter.employeeId === undefined
          ? {}
          : { OR: [{ fromEmployeeId: filter.employeeId }, { toEmployeeId: filter.employeeId }] },
      ],
      ...(filter.status === undefined ? {} : { status: filter.status }),
      ...(filter.kind === undefined ? {} : { kind: filter.kind }),
      ...(filter.assetId === undefined ? {} : { assetId: filter.assetId }),
    };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.assetTransfer.findMany({
        where,
        select: TRANSFER_SELECT,
        orderBy: [{ requestedAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.assetTransfer.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(id: string, database: DatabaseClient = this.prisma): Promise<TransferRecord | null> {
    return database.assetTransfer.findUnique({ where: { id }, select: TRANSFER_SELECT });
  }

  /** CC-01: whether someone in the receiving department could approve this transfer. */
  hasEligibleApprover(database: DatabaseClient, query: ApproverQuery): Promise<boolean> {
    return hasEligibleApprover(database, query);
  }

  findAsset(database: DatabaseClient, id: string): Promise<TransferableAsset | null> {
    return database.asset.findUnique({
      where: { id },
      select: { id: true, status: true, condition: true, departmentId: true, locationId: true },
    });
  }

  async findHolding(database: DatabaseClient, assetId: string): Promise<CurrentHolding | null> {
    const assignment = await database.assetAssignment.findFirst({
      where: { assetId, status: 'ACTIVE' },
      select: {
        id: true,
        allocatedOn: true,
        employee: { select: { id: true, departmentId: true } },
      },
    });
    return assignment === null
      ? null
      : {
          assignmentId: assignment.id,
          employeeId: assignment.employee.id,
          employeeDepartmentId: assignment.employee.departmentId,
          allocatedOn: assignment.allocatedOn,
        };
  }

  /** Whether any assignment of the asset is still pending or active. */
  async hasOpenAssignment(database: DatabaseClient, assetId: string): Promise<boolean> {
    const count = await database.assetAssignment.count({
      where: { assetId, status: { in: ['PENDING_APPROVAL', 'PENDING_ACKNOWLEDGEMENT', 'ACTIVE'] } },
    });
    return count > 0;
  }

  /** MNT-3: work on the asset is under way. */
  isInRepair(database: DatabaseClient, assetId: string): Promise<boolean> {
    return isInRepair(database, assetId);
  }

  async hasOpenTransfer(database: DatabaseClient, assetId: string): Promise<boolean> {
    const count = await database.assetTransfer.count({
      where: { assetId, status: { in: OPEN_TRANSFER_STATUSES } },
    });
    return count > 0;
  }

  async findEmployee(database: DatabaseClient, id: string): Promise<TransferEmployee | null> {
    const employee = await database.employee.findUnique({
      where: { id },
      select: { id: true, employmentStatus: true, departmentId: true },
    });
    return employee === null
      ? null
      : {
          id: employee.id,
          active: employee.employmentStatus === 'ACTIVE',
          departmentId: employee.departmentId,
        };
  }

  async findDepartment(database: DatabaseClient, id: string): Promise<ActiveRecord | null> {
    const department = await database.department.findUnique({
      where: { id },
      select: { id: true, isActive: true },
    });
    return department === null ? null : { id: department.id, active: department.isActive };
  }

  async findLocation(database: DatabaseClient, id: string): Promise<ActiveRecord | null> {
    const location = await database.location.findUnique({
      where: { id },
      select: { id: true, isActive: true },
    });
    return location === null ? null : { id: location.id, active: location.isActive };
  }

  async settings(
    database: DatabaseClient,
  ): Promise<{ approvalEnabled: boolean; timeZone: string }> {
    const settings = await database.organizationSettings.findFirstOrThrow({
      select: { allocationApprovalEnabled: true, timeZone: true },
    });
    return { approvalEnabled: settings.allocationApprovalEnabled, timeZone: settings.timeZone };
  }

  create(database: DatabaseClient, data: NewTransfer): Promise<TransferRecord> {
    return database.assetTransfer.create({ data, select: TRANSFER_SELECT });
  }

  /** Writes the step only if the transfer is still in the expected status (T91). */
  async step(
    database: DatabaseClient,
    id: string,
    from: TransferStatus,
    to: TransferStatus,
    data: TransferStepData,
  ): Promise<TransferRecord | null> {
    const { count } = await database.assetTransfer.updateMany({
      where: { id, status: from },
      data: { ...data, status: to },
    });
    return count === 0 ? null : this.findById(id, database);
  }

  /** Ends the holder's assignment only if it is still active; false if it had moved on. */
  async closeAssignment(database: DatabaseClient, assignmentId: string): Promise<boolean> {
    const { count } = await database.assetAssignment.updateMany({
      where: { id: assignmentId, status: 'ACTIVE' },
      data: { status: 'TRANSFERRED' },
    });
    return count === 1;
  }

  createAssignment(database: DatabaseClient, holding: NewHolding): Promise<{ id: string }> {
    return database.assetAssignment.create({
      data: {
        assetId: holding.assetId,
        employeeId: holding.employeeId,
        status: 'ACTIVE',
        allocatedOn: holding.allocatedOn,
        conditionAtAllocation: holding.condition,
        allocatedById: holding.allocatedById,
        acknowledgedAt: holding.acknowledgedAt,
      },
      select: { id: true },
    });
  }

  async placeAsset(
    database: DatabaseClient,
    assetId: string,
    place: { departmentId?: string | null; locationId?: string },
  ): Promise<void> {
    await database.asset.update({ where: { id: assetId }, data: place });
  }

  async addAssetEvent(
    database: DatabaseClient,
    event: { assetId: string; status: AssetStatus; reason: string; actorId: string },
  ): Promise<void> {
    await database.assetLifecycleEvent.create({
      data: {
        assetId: event.assetId,
        fromStatus: event.status,
        toStatus: event.status,
        reason: event.reason,
        actorId: event.actorId,
      },
    });
  }
}
