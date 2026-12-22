import { Injectable } from '@nestjs/common';
import { readCustomFieldDefinitions } from '../asset-categories/custom-fields';
import type { CustomFieldDefinition } from '../asset-categories/custom-fields';
import type { SortDirection } from '../common/master-data';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { OPEN_ASSIGNMENT_STATUSES } from '../assignments/assignment-rules';
import type { AssetCondition, AssetStatus } from '../generated/prisma/enums';
import type { AssetHolder, AssetScope } from './asset-scope';

const ASSET_SELECT = {
  id: true,
  assetTag: true,
  name: true,
  manufacturer: true,
  model: true,
  serialNumber: true,
  description: true,
  purchaseDate: true,
  purchaseCost: true,
  vendor: true,
  invoiceNumber: true,
  warrantyStartDate: true,
  warrantyEndDate: true,
  warrantyProvider: true,
  warrantyReference: true,
  amcDetails: true,
  usefulLifeYears: true,
  residualValue: true,
  departmentId: true,
  condition: true,
  status: true,
  remarks: true,
  customValues: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, code: true, name: true, customFieldDefinitions: true } },
  location: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
  // The open assignment, if any: at most one exists (uq_asset_assignments_open_asset).
  assignments: {
    where: { status: { in: OPEN_ASSIGNMENT_STATUSES } },
    select: {
      id: true,
      status: true,
      employee: { select: { id: true, employeeCode: true, fullName: true, departmentId: true } },
    },
    take: 1,
  },
  // The photo (DOC-7): the newest image the view route would serve, so the same conditions.
  documents: {
    where: {
      kind: 'IMAGE',
      scanStatus: 'CLEAN',
      removedAt: null,
      maintenanceRequestId: null,
    },
    select: { id: true },
    orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
    take: 1,
  },
} satisfies Prisma.AssetSelect;

export type AssetRecord = Prisma.AssetGetPayload<{ select: typeof ASSET_SELECT }>;

/** Who holds the asset through its open assignment, for scope checks. */
export function holderOf(asset: AssetRecord): AssetHolder | null {
  const employee = asset.assignments[0]?.employee;
  return employee === undefined
    ? null
    : { employeeId: employee.id, departmentId: employee.departmentId };
}

const OPEN_ASSIGNMENT = { status: { in: OPEN_ASSIGNMENT_STATUSES } };

/** The scope as a query: the same rule as isAssetVisible, applied by the database. */
export function assetScopeWhere(scope: AssetScope): Prisma.AssetWhereInput {
  switch (scope.kind) {
    case 'all':
      return {};
    case 'department':
      return {
        OR: [
          { departmentId: scope.departmentId },
          {
            assignments: {
              some: { ...OPEN_ASSIGNMENT, employee: { departmentId: scope.departmentId } },
            },
          },
        ],
      };
    case 'own':
      return { assignments: { some: { ...OPEN_ASSIGNMENT, employeeId: scope.employeeId } } };
  }
}

export const ASSET_SORT_FIELDS = ['assetTag', 'name', 'purchaseDate', 'createdAt'] as const;
export type AssetSortField = (typeof ASSET_SORT_FIELDS)[number];

export interface AssetListFilter extends PageRequest {
  readonly search: string | undefined;
  readonly status: AssetStatus | undefined;
  readonly condition: AssetCondition | undefined;
  readonly categoryId: string | undefined;
  readonly departmentId: string | undefined;
  readonly locationId: string | undefined;
  readonly sortBy: AssetSortField;
  readonly sortDirection: SortDirection;
}

/** The filters and sort of a list, without paging: what an export takes. */
export type AssetExportFilter = Omit<AssetListFilter, 'page' | 'pageSize'>;

function whereFor(filter: AssetExportFilter, scope: AssetScope): Prisma.AssetWhereInput {
  const search = filter.search;
  return {
    AND: [assetScopeWhere(scope)],
    ...(filter.status === undefined ? {} : { status: filter.status }),
    ...(filter.condition === undefined ? {} : { condition: filter.condition }),
    ...(filter.categoryId === undefined ? {} : { categoryId: filter.categoryId }),
    ...(filter.departmentId === undefined ? {} : { departmentId: filter.departmentId }),
    ...(filter.locationId === undefined ? {} : { locationId: filter.locationId }),
    ...(search === undefined
      ? {}
      : {
          OR: (['assetTag', 'name', 'serialNumber', 'manufacturer', 'model'] as const).map(
            (field) => ({ [field]: { contains: search, mode: 'insensitive' } }),
          ),
        }),
  };
}

/** The sort column comes from an allow-list; the id keeps pages and exports stable. */
function orderFor(filter: AssetExportFilter): Prisma.AssetOrderByWithRelationInput[] {
  return [{ [filter.sortBy]: filter.sortDirection }, { id: 'asc' }];
}

/** The fields an Asset Manager edits. Tag, category, status and creator are not among them. */
export interface AssetEditableData {
  readonly name: string;
  readonly manufacturer: string | null;
  readonly model: string | null;
  readonly serialNumber: string | null;
  readonly description: string | null;
  readonly purchaseDate: Date | null;
  readonly purchaseCost: string | null;
  readonly vendor: string | null;
  readonly invoiceNumber: string | null;
  readonly warrantyStartDate: Date | null;
  readonly warrantyEndDate: Date | null;
  readonly warrantyProvider: string | null;
  readonly warrantyReference: string | null;
  readonly amcDetails: string | null;
  readonly locationId: string | null;
  readonly departmentId: string | null;
  readonly condition: AssetCondition;
  readonly remarks: string | null;
  readonly customValues: Prisma.InputJsonObject;
}

export interface NewAsset extends AssetEditableData {
  readonly assetTag: string;
  readonly categoryId: string;
  readonly createdById: string;
  /** Depreciation settings from the category defaults (DPR-3). */
  readonly usefulLifeYears: number | null;
  readonly residualValue: string | null;
}

export interface ActiveCategory {
  readonly id: string;
  readonly code: string;
  readonly definitions: CustomFieldDefinition[];
  readonly defaultUsefulLifeYears: number | null;
  readonly defaultResidualPercent: string | null;
}

const EVENT_SELECT = {
  fromStatus: true,
  toStatus: true,
  reason: true,
  createdAt: true,
  actor: { select: { email: true } },
} satisfies Prisma.AssetLifecycleEventSelect;

export type AssetEventRecord = Prisma.AssetLifecycleEventGetPayload<{
  select: typeof EVENT_SELECT;
}>;

@Injectable()
export class AssetRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: AssetListFilter, scope: AssetScope): Promise<PageResult<AssetRecord>> {
    const where = whereFor(filter, scope);
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.asset.findMany({
        where,
        select: ASSET_SELECT,
        orderBy: orderFor(filter),
        ...toSkipTake(filter),
      }),
      this.prisma.asset.count({ where }),
    ]);
    return { items, totalItems };
  }

  /** Rows for an export, in list order. The caller asks for one more than it accepts. */
  exportRows(filter: AssetExportFilter, scope: AssetScope, take: number): Promise<AssetRecord[]> {
    return this.prisma.asset.findMany({
      where: whereFor(filter, scope),
      select: ASSET_SELECT,
      orderBy: orderFor(filter),
      take,
    });
  }

  findById(id: string, database: DatabaseClient = this.prisma): Promise<AssetRecord | null> {
    return database.asset.findUnique({ where: { id }, select: ASSET_SELECT });
  }

  async findActiveCategory(database: DatabaseClient, id: string): Promise<ActiveCategory | null> {
    const category = await database.assetCategory.findFirst({
      where: { id, isActive: true },
      select: {
        id: true,
        code: true,
        customFieldDefinitions: true,
        defaultUsefulLifeYears: true,
        defaultResidualPercent: true,
      },
    });
    return category === null
      ? null
      : {
          id: category.id,
          code: category.code,
          definitions: readCustomFieldDefinitions(category.customFieldDefinitions),
          defaultUsefulLifeYears: category.defaultUsefulLifeYears,
          defaultResidualPercent:
            category.defaultResidualPercent === null
              ? null
              : category.defaultResidualPercent.toFixed(2),
        };
  }

  async isActiveLocation(database: DatabaseClient, id: string): Promise<boolean> {
    return (await database.location.count({ where: { id, isActive: true } })) === 1;
  }

  async isActiveDepartment(database: DatabaseClient, id: string): Promise<boolean> {
    return (await database.department.count({ where: { id, isActive: true } })) === 1;
  }

  /** Case-insensitive, like the unique index on upper(serial_number). */
  async isSerialTaken(
    database: DatabaseClient,
    serialNumber: string,
    exceptAssetId?: string,
  ): Promise<boolean> {
    const count = await database.asset.count({
      where: {
        serialNumber: { equals: serialNumber, mode: 'insensitive' },
        ...(exceptAssetId === undefined ? {} : { id: { not: exceptAssetId } }),
      },
    });
    return count > 0;
  }

  /**
   * The next number for a category. The upsert takes a row lock, so concurrent registrations in
   * one category queue here and each gets a different number.
   */
  async nextTagSequence(database: DatabaseClient, categoryId: string): Promise<number> {
    const rows = await database.$queryRaw<{ last_value: number }[]>`
      INSERT INTO asset_tag_sequences (category_id, last_value)
      VALUES (${categoryId}::uuid, 1)
      ON CONFLICT (category_id)
      DO UPDATE SET last_value = asset_tag_sequences.last_value + 1
      RETURNING last_value
    `;
    const value = rows[0]?.last_value;
    if (value === undefined) {
      throw new Error('Tag sequence returned no value');
    }
    return value;
  }

  async tagPrefix(database: DatabaseClient): Promise<string> {
    const settings = await database.organizationSettings.findUnique({
      where: { id: 1 },
      select: { assetTagPrefix: true },
    });
    if (settings === null) {
      throw new Error('Organization settings row is missing');
    }
    return settings.assetTagPrefix;
  }

  async create(database: DatabaseClient, data: NewAsset): Promise<AssetRecord> {
    return database.asset.create({ data, select: ASSET_SELECT });
  }

  /** Writes only if the row still carries the timestamp the caller read; null otherwise. */
  async update(
    database: DatabaseClient,
    id: string,
    data: AssetEditableData,
    expectedUpdatedAt: Date,
  ): Promise<AssetRecord | null> {
    const { count } = await database.asset.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data,
    });
    return count === 0 ? null : this.findById(id, database);
  }

  async setStatus(
    database: DatabaseClient,
    id: string,
    status: AssetStatus,
    expectedUpdatedAt: Date,
  ): Promise<AssetRecord | null> {
    const { count } = await database.asset.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data: { status },
    });
    return count === 0 ? null : this.findById(id, database);
  }

  async addEvent(
    database: DatabaseClient,
    event: {
      assetId: string;
      fromStatus: AssetStatus | null;
      toStatus: AssetStatus;
      reason: string | null;
      actorId: string;
    },
  ): Promise<void> {
    await database.assetLifecycleEvent.create({ data: event });
  }

  history(assetId: string): Promise<AssetEventRecord[]> {
    return this.prisma.assetLifecycleEvent.findMany({
      where: { assetId },
      select: EVENT_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }
}
