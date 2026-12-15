import { Injectable } from '@nestjs/common';
import { assetScopeWhere } from '../assets/asset.repository';
import type { AssetScope } from '../assets/asset-scope';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { AssetStatus } from '../generated/prisma/enums';
import { addDays } from '../warranty/warranty-rules';
import type { ReportId } from './report-definitions';

/** The filters every report accepts (RPT-A04). All of them narrow; none widens the scope. */
export interface ReportFilter {
  readonly dateFrom: string | undefined;
  readonly dateTo: string | undefined;
  readonly categoryId: string | undefined;
  readonly departmentId: string | undefined;
  readonly locationId: string | undefined;
  readonly status: AssetStatus | undefined;
}

/** Which rows to read: a page, or the whole export. */
export interface ReportWindow {
  readonly skip: number;
  readonly take: number;
}

const NAME = { select: { name: true } } as const;

const ASSET_SELECT = {
  assetTag: true,
  name: true,
  status: true,
  condition: true,
  serialNumber: true,
  purchaseDate: true,
  purchaseCost: true,
  usefulLifeYears: true,
  residualValue: true,
  warrantyEndDate: true,
  warrantyProvider: true,
  category: NAME,
  department: NAME,
  location: NAME,
  assignments: {
    where: { status: 'ACTIVE' },
    select: { employee: { select: { fullName: true } } },
    take: 1,
  },
  retirement: { select: { retirementDate: true } },
} satisfies Prisma.AssetSelect;

const ASSET_SUMMARY = {
  select: { assetTag: true, name: true, category: NAME, department: NAME },
} as const;

const ASSIGNMENT_SELECT = {
  status: true,
  allocatedOn: true,
  asset: ASSET_SUMMARY,
  employee: { select: { fullName: true, department: NAME } },
} satisfies Prisma.AssetAssignmentSelect;

const RETURN_SELECT = {
  returnedOn: true,
  conditionAtReturn: true,
  inspectionOutcome: true,
  status: true,
  assignment: { select: { asset: ASSET_SUMMARY, employee: { select: { fullName: true } } } },
} satisfies Prisma.AssetReturnSelect;

const TRANSFER_SELECT = {
  transferDate: true,
  kind: true,
  status: true,
  asset: ASSET_SUMMARY,
  fromEmployee: { select: { fullName: true } },
  toEmployee: { select: { fullName: true } },
  fromDepartment: NAME,
  toDepartment: NAME,
  fromLocation: NAME,
  toLocation: NAME,
} satisfies Prisma.AssetTransferSelect;

const AMC_SELECT = {
  endDate: true,
  vendor: true,
  contractReference: true,
  cost: true,
  asset: ASSET_SUMMARY,
} satisfies Prisma.AssetAmcContractSelect;

const MAINTENANCE_SELECT = {
  createdAt: true,
  priority: true,
  status: true,
  serviceProvider: true,
  repairCost: true,
  completionDate: true,
  asset: ASSET_SUMMARY,
  assignedTo: { select: { email: true, employee: { select: { fullName: true } } } },
} satisfies Prisma.AssetMaintenanceRequestSelect;

const RETIREMENT_SELECT = {
  retirementDate: true,
  reason: true,
  disposalMethod: true,
  disposalDate: true,
  disposalValue: true,
  asset: ASSET_SUMMARY,
} satisfies Prisma.AssetRetirementSelect;

export type AssetReportRecord = Prisma.AssetGetPayload<{ select: typeof ASSET_SELECT }>;
export type AssignmentReportRecord = Prisma.AssetAssignmentGetPayload<{
  select: typeof ASSIGNMENT_SELECT;
}>;
export type ReturnReportRecord = Prisma.AssetReturnGetPayload<{ select: typeof RETURN_SELECT }>;
export type TransferReportRecord = Prisma.AssetTransferGetPayload<{
  select: typeof TRANSFER_SELECT;
}>;
export type AmcReportRecord = Prisma.AssetAmcContractGetPayload<{ select: typeof AMC_SELECT }>;
export type MaintenanceReportRecord = Prisma.AssetMaintenanceRequestGetPayload<{
  select: typeof MAINTENANCE_SELECT;
}>;
export type RetirementReportRecord = Prisma.AssetRetirementGetPayload<{
  select: typeof RETIREMENT_SELECT;
}>;

/** The records behind one report page, tagged with the table they came from. */
export type ReportRecords =
  | { readonly family: 'asset'; readonly records: AssetReportRecord[] }
  | { readonly family: 'assignment'; readonly records: AssignmentReportRecord[] }
  | { readonly family: 'return'; readonly records: ReturnReportRecord[] }
  | { readonly family: 'transfer'; readonly records: TransferReportRecord[] }
  | { readonly family: 'amc'; readonly records: AmcReportRecord[] }
  | { readonly family: 'maintenance'; readonly records: MaintenanceReportRecord[] }
  | { readonly family: 'retirement'; readonly records: RetirementReportRecord[] };

/** How to read one report: its table, filter and order. Only this file speaks Prisma. */
type Plan =
  | {
      readonly family: 'asset';
      readonly where: Prisma.AssetWhereInput;
      readonly orderBy: Prisma.AssetOrderByWithRelationInput[];
    }
  | {
      readonly family: 'assignment';
      readonly where: Prisma.AssetAssignmentWhereInput;
      readonly orderBy: Prisma.AssetAssignmentOrderByWithRelationInput[];
    }
  | {
      readonly family: 'return';
      readonly where: Prisma.AssetReturnWhereInput;
      readonly orderBy: Prisma.AssetReturnOrderByWithRelationInput[];
    }
  | {
      readonly family: 'transfer';
      readonly where: Prisma.AssetTransferWhereInput;
      readonly orderBy: Prisma.AssetTransferOrderByWithRelationInput[];
    }
  | {
      readonly family: 'amc';
      readonly where: Prisma.AssetAmcContractWhereInput;
      readonly orderBy: Prisma.AssetAmcContractOrderByWithRelationInput[];
    }
  | {
      readonly family: 'maintenance';
      readonly where: Prisma.AssetMaintenanceRequestWhereInput;
      readonly orderBy: Prisma.AssetMaintenanceRequestOrderByWithRelationInput[];
    }
  | {
      readonly family: 'retirement';
      readonly where: Prisma.AssetRetirementWhereInput;
      readonly orderBy: Prisma.AssetRetirementOrderByWithRelationInput[];
    };

const toDate = (value: string): Date => new Date(`${value}T00:00:00Z`);

/** An inclusive range on a date column, or no condition at all. */
function dateRange(filter: ReportFilter): Prisma.DateTimeFilter | undefined {
  if (filter.dateFrom === undefined && filter.dateTo === undefined) {
    return undefined;
  }
  return {
    ...(filter.dateFrom === undefined ? {} : { gte: toDate(filter.dateFrom) }),
    ...(filter.dateTo === undefined ? {} : { lte: toDate(filter.dateTo) }),
  };
}

/** The same range on a timestamp column: whole UTC days, the end day included. */
function instantRange(filter: ReportFilter): Prisma.DateTimeFilter | undefined {
  if (filter.dateFrom === undefined && filter.dateTo === undefined) {
    return undefined;
  }
  return {
    ...(filter.dateFrom === undefined ? {} : { gte: toDate(filter.dateFrom) }),
    ...(filter.dateTo === undefined ? {} : { lt: toDate(addDays(filter.dateTo, 1)) }),
  };
}

/** The caller's scope AND the asset filters: a filter can only narrow (T141). */
function assetWhere(scope: AssetScope, filter: ReportFilter): Prisma.AssetWhereInput {
  return {
    AND: [
      assetScopeWhere(scope),
      {
        categoryId: filter.categoryId,
        departmentId: filter.departmentId,
        locationId: filter.locationId,
        status: filter.status,
      },
    ],
  };
}

const NOT_RETIRED = { status: { not: 'RETIRED' } } satisfies Prisma.AssetWhereInput;
const BY_TAG = { assetTag: 'asc' } satisfies Prisma.AssetOrderByWithRelationInput;
const ASSET_BY_TAG = { asset: BY_TAG };
const NAME_ORDER = { name: 'asc' } as const;

function plan(id: ReportId, scope: AssetScope, filter: ReportFilter): Plan {
  const assets = assetWhere(scope, filter);
  const purchased = { AND: [assets, { purchaseDate: dateRange(filter) }] };
  switch (id) {
    case 'asset-register':
    case 'depreciation':
      return { family: 'asset', where: purchased, orderBy: [BY_TAG] };
    case 'assets-by-category':
      return { family: 'asset', where: purchased, orderBy: [{ category: NAME_ORDER }, BY_TAG] };
    case 'assets-by-department':
      // Postgres sorts the assets with no department last.
      return { family: 'asset', where: purchased, orderBy: [{ department: NAME_ORDER }, BY_TAG] };
    case 'assets-by-location':
      return { family: 'asset', where: purchased, orderBy: [{ location: NAME_ORDER }, BY_TAG] };
    case 'available-assets':
      return {
        family: 'asset',
        where: { AND: [purchased, { status: 'AVAILABLE' }] },
        orderBy: [BY_TAG],
      };
    case 'warranty-expiry':
      return {
        family: 'asset',
        where: {
          AND: [assets, NOT_RETIRED, { warrantyEndDate: { not: null, ...dateRange(filter) } }],
        },
        orderBy: [{ warrantyEndDate: 'asc' }, BY_TAG],
      };
    case 'assigned-assets':
      return {
        family: 'assignment',
        where: { status: 'ACTIVE', asset: assets, allocatedOn: dateRange(filter) },
        orderBy: [ASSET_BY_TAG],
      };
    case 'allocation-history':
      return {
        family: 'assignment',
        where: { asset: assets, allocatedOn: dateRange(filter) },
        orderBy: [{ allocatedOn: 'desc' }, { allocatedAt: 'desc' }],
      };
    case 'return-history':
      return {
        family: 'return',
        where: { assignment: { asset: assets }, returnedOn: dateRange(filter) },
        orderBy: [{ returnedOn: 'desc' }, { processedAt: 'desc' }],
      };
    case 'transfer-history':
      return {
        family: 'transfer',
        where: { asset: assets, transferDate: dateRange(filter) },
        orderBy: [{ transferDate: 'desc' }, { requestedAt: 'desc' }],
      };
    case 'amc-expiry':
      return {
        family: 'amc',
        where: { asset: { AND: [assets, NOT_RETIRED] }, endDate: dateRange(filter) },
        orderBy: [{ endDate: 'asc' }, ASSET_BY_TAG],
      };
    case 'maintenance-history':
      return {
        family: 'maintenance',
        where: { asset: assets, createdAt: instantRange(filter) },
        orderBy: [{ createdAt: 'desc' }],
      };
    case 'retired-assets':
      return {
        family: 'retirement',
        where: { asset: assets, retirementDate: dateRange(filter) },
        orderBy: [{ retirementDate: 'desc' }, { createdAt: 'desc' }],
      };
  }
}

@Injectable()
export class ReportRepository {
  constructor(private readonly prisma: PrismaService) {}

  async timeZone(): Promise<string> {
    const settings = await this.prisma.organizationSettings.findFirstOrThrow({
      select: { timeZone: true },
    });
    return settings.timeZone;
  }

  /** How many rows the report holds for this caller and these filters. */
  count(id: ReportId, scope: AssetScope, filter: ReportFilter): Promise<number> {
    const query = plan(id, scope, filter);
    switch (query.family) {
      case 'asset':
        return this.prisma.asset.count({ where: query.where });
      case 'assignment':
        return this.prisma.assetAssignment.count({ where: query.where });
      case 'return':
        return this.prisma.assetReturn.count({ where: query.where });
      case 'transfer':
        return this.prisma.assetTransfer.count({ where: query.where });
      case 'amc':
        return this.prisma.assetAmcContract.count({ where: query.where });
      case 'maintenance':
        return this.prisma.assetMaintenanceRequest.count({ where: query.where });
      case 'retirement':
        return this.prisma.assetRetirement.count({ where: query.where });
    }
  }

  /** One window of the report's records, in the report's order. */
  async read(
    id: ReportId,
    scope: AssetScope,
    filter: ReportFilter,
    window: ReportWindow,
  ): Promise<ReportRecords> {
    const query = plan(id, scope, filter);
    switch (query.family) {
      case 'asset':
        return {
          family: query.family,
          records: await this.prisma.asset.findMany({
            where: query.where,
            orderBy: query.orderBy,
            select: ASSET_SELECT,
            ...window,
          }),
        };
      case 'assignment':
        return {
          family: query.family,
          records: await this.prisma.assetAssignment.findMany({
            where: query.where,
            orderBy: query.orderBy,
            select: ASSIGNMENT_SELECT,
            ...window,
          }),
        };
      case 'return':
        return {
          family: query.family,
          records: await this.prisma.assetReturn.findMany({
            where: query.where,
            orderBy: query.orderBy,
            select: RETURN_SELECT,
            ...window,
          }),
        };
      case 'transfer':
        return {
          family: query.family,
          records: await this.prisma.assetTransfer.findMany({
            where: query.where,
            orderBy: query.orderBy,
            select: TRANSFER_SELECT,
            ...window,
          }),
        };
      case 'amc':
        return {
          family: query.family,
          records: await this.prisma.assetAmcContract.findMany({
            where: query.where,
            orderBy: query.orderBy,
            select: AMC_SELECT,
            ...window,
          }),
        };
      case 'maintenance':
        return {
          family: query.family,
          records: await this.prisma.assetMaintenanceRequest.findMany({
            where: query.where,
            orderBy: query.orderBy,
            select: MAINTENANCE_SELECT,
            ...window,
          }),
        };
      case 'retirement':
        return {
          family: query.family,
          records: await this.prisma.assetRetirement.findMany({
            where: query.where,
            orderBy: query.orderBy,
            select: RETIREMENT_SELECT,
            ...window,
          }),
        };
    }
  }
}
