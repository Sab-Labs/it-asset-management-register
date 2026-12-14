import { Injectable } from '@nestjs/common';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { AssetCondition, AssetStatus, AssignmentStatus } from '../generated/prisma/enums';
import type { AssignmentScope } from './assignment-scope';
import { hasEligibleApprover } from './eligible-approvers';
import type { ApproverQuery } from './eligible-approvers';

const ASSIGNMENT_SELECT = {
  id: true,
  status: true,
  allocatedOn: true,
  conditionAtAllocation: true,
  remarks: true,
  allocatedAt: true,
  decidedAt: true,
  decisionReason: true,
  acknowledgedAt: true,
  cancelledAt: true,
  cancelReason: true,
  updatedAt: true,
  asset: { select: { id: true, assetTag: true, name: true } },
  employee: { select: { id: true, employeeCode: true, fullName: true, departmentId: true } },
  allocatedBy: { select: { email: true } },
  decidedBy: { select: { email: true } },
  cancelledBy: { select: { email: true } },
} satisfies Prisma.AssetAssignmentSelect;

export type AssignmentRecord = Prisma.AssetAssignmentGetPayload<{
  select: typeof ASSIGNMENT_SELECT;
}>;

export interface AssignmentListFilter extends PageRequest {
  readonly status: AssignmentStatus | undefined;
  readonly employeeId: string | undefined;
  readonly assetId: string | undefined;
}

/** What allocation needs to know about the asset, read inside the transaction. */
export interface AllocatableAsset {
  readonly id: string;
  readonly status: AssetStatus;
  readonly purchaseDate: Date | null;
  readonly categoryActive: boolean;
}

export interface AllocatableEmployee {
  readonly id: string;
  readonly active: boolean;
  readonly departmentId: string | null;
}

export interface NewAssignment {
  readonly assetId: string;
  readonly employeeId: string;
  readonly status: AssignmentStatus;
  readonly allocatedOn: Date;
  readonly conditionAtAllocation: AssetCondition;
  readonly remarks: string | null;
  readonly allocatedById: string;
}

/** The fields a workflow step writes besides the status. */
export type AssignmentStepData = Pick<
  Prisma.AssetAssignmentUncheckedUpdateInput,
  | 'decidedById'
  | 'decidedAt'
  | 'decisionReason'
  | 'acknowledgedAt'
  | 'cancelledById'
  | 'cancelledAt'
  | 'cancelReason'
>;

function scopeWhere(scope: AssignmentScope): Prisma.AssetAssignmentWhereInput {
  switch (scope.kind) {
    case 'all':
      return {};
    case 'department':
      return { employee: { departmentId: scope.departmentId } };
    case 'own':
      return { employeeId: scope.employeeId };
  }
}

@Injectable()
export class AssignmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    filter: AssignmentListFilter,
    scope: AssignmentScope,
  ): Promise<PageResult<AssignmentRecord>> {
    const where: Prisma.AssetAssignmentWhereInput = {
      AND: [scopeWhere(scope)],
      ...(filter.status === undefined ? {} : { status: filter.status }),
      ...(filter.employeeId === undefined ? {} : { employeeId: filter.employeeId }),
      ...(filter.assetId === undefined ? {} : { assetId: filter.assetId }),
    };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.assetAssignment.findMany({
        where,
        select: ASSIGNMENT_SELECT,
        orderBy: [{ allocatedAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.assetAssignment.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(id: string, database: DatabaseClient = this.prisma): Promise<AssignmentRecord | null> {
    return database.assetAssignment.findUnique({ where: { id }, select: ASSIGNMENT_SELECT });
  }

  async findAllocatableAsset(
    database: DatabaseClient,
    id: string,
  ): Promise<AllocatableAsset | null> {
    const asset = await database.asset.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        purchaseDate: true,
        category: { select: { isActive: true } },
      },
    });
    return asset === null
      ? null
      : {
          id: asset.id,
          status: asset.status,
          purchaseDate: asset.purchaseDate,
          categoryActive: asset.category.isActive,
        };
  }

  async findEmployee(database: DatabaseClient, id: string): Promise<AllocatableEmployee | null> {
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

  /** CC-01: whether someone in the department could approve this allocation. */
  hasEligibleApprover(database: DatabaseClient, query: ApproverQuery): Promise<boolean> {
    return hasEligibleApprover(database, query);
  }

  async approvalEnabled(database: DatabaseClient): Promise<{ enabled: boolean; timeZone: string }> {
    const settings = await database.organizationSettings.findFirstOrThrow({
      select: { allocationApprovalEnabled: true, timeZone: true },
    });
    return { enabled: settings.allocationApprovalEnabled, timeZone: settings.timeZone };
  }

  /** Moves the asset only if it is still in the expected status; false if it had moved on. */
  async moveAsset(
    database: DatabaseClient,
    assetId: string,
    from: AssetStatus,
    to: AssetStatus,
  ): Promise<boolean> {
    const { count } = await database.asset.updateMany({
      where: { id: assetId, status: from },
      data: { status: to },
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

  async create(database: DatabaseClient, data: NewAssignment): Promise<AssignmentRecord> {
    return database.assetAssignment.create({ data, select: ASSIGNMENT_SELECT });
  }

  /** Writes the step only if the assignment is still in the expected status (T79). */
  async step(
    database: DatabaseClient,
    id: string,
    from: AssignmentStatus,
    to: AssignmentStatus,
    data: AssignmentStepData,
  ): Promise<AssignmentRecord | null> {
    const { count } = await database.assetAssignment.updateMany({
      where: { id, status: from },
      data: { ...data, status: to },
    });
    return count === 0 ? null : this.findById(id, database);
  }
}
