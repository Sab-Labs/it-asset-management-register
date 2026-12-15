import { Injectable } from '@nestjs/common';
import { assetScopeWhere } from '../assets/asset.repository';
import type { AssetScope } from '../assets/asset-scope';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { AssetStatus, MaintenanceStatus } from '../generated/prisma/enums';
import { maintenanceScopeWhere } from '../maintenance-requests/maintenance.repository';
import type { MaintenanceScope } from '../maintenance-requests/maintenance-scope';
import { addDays } from '../warranty/warranty-rules';
import { WARRANTY_BANDS } from './dashboard-rules';
import type { PurchaseDay, WarrantyBand } from './dashboard-rules';

export interface DashboardSettings {
  readonly timeZone: string;
  readonly currency: string;
  readonly warrantyReminderDays: number[];
}

export interface DashboardInput {
  readonly scope: AssetScope;
  /** YYYY-MM-DD in the organization time zone. */
  readonly today: string;
  /** Days ahead that count as "nearing expiry". */
  readonly nearingDays: number;
  /** First day of the procurement window, and the first day after it (YYYY-MM-DD). */
  readonly purchasesFrom: string;
  readonly purchasesUntil: string;
  readonly maintenance: {
    readonly scope: MaintenanceScope;
    readonly mineUserId: string | null;
  } | null;
}

export interface Group {
  readonly id: string | null;
  readonly name: string | null;
  readonly count: number;
}

export interface DashboardData {
  readonly statuses: readonly { readonly status: AssetStatus; readonly count: number }[];
  readonly lostOrDamaged: number;
  readonly warrantyExpiring: number;
  readonly warrantyExpired: number;
  readonly warrantyBands: Readonly<Record<WarrantyBand, number>>;
  readonly warrantyNotRecorded: number;
  readonly categories: readonly Group[];
  readonly departments: readonly Group[];
  readonly locations: readonly Group[];
  readonly purchaseDays: readonly PurchaseDay[];
  readonly withoutPurchaseDate: number;
  readonly maintenance: {
    readonly statuses: readonly { readonly status: MaintenanceStatus; readonly count: number }[];
    readonly mine: number | null;
  } | null;
}

const OPEN_MAINTENANCE: MaintenanceStatus[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_PARTS'];
const NOT_RETIRED: Prisma.AssetWhereInput = { status: { not: 'RETIRED' } };

const toDate = (value: string): Date => new Date(`${value}T00:00:00Z`);

/** A warranty band as a date range on the end date; null bounds are open. */
function bandWhere(today: string, minDays: number | null, maxDays: number | null) {
  return {
    warrantyEndDate: {
      ...(minDays === null ? {} : { gte: toDate(addDays(today, minDays)) }),
      ...(maxDays === null ? {} : { lte: toDate(addDays(today, maxDays)) }),
    },
  } satisfies Prisma.AssetWhereInput;
}

function withNames(
  rows: readonly { id: string | null; count: number }[],
  names: readonly { id: string; name: string }[],
): Group[] {
  return rows.map((row) => ({
    id: row.id,
    name: names.find((named) => named.id === row.id)?.name ?? null,
    count: row.count,
  }));
}

/**
 * Every dashboard figure is a grouped count or sum computed by the database inside the
 * caller's scope (T133, T137); no per-asset rows are read. One read transaction gives a
 * consistent snapshot and holds a single pool connection per request.
 */
@Injectable()
export class DashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  settings(): Promise<DashboardSettings> {
    return this.prisma.organizationSettings.findFirstOrThrow({
      select: { timeZone: true, currency: true, warrantyReminderDays: true },
    });
  }

  load(input: DashboardInput): Promise<DashboardData> {
    const scoped = (...filters: Prisma.AssetWhereInput[]): Prisma.AssetWhereInput => ({
      AND: [assetScopeWhere(input.scope), ...filters],
    });
    const active = scoped(NOT_RETIRED);

    return this.prisma.$transaction(
      async (tx) => {
        const count = (where: Prisma.AssetWhereInput): Promise<number> => tx.asset.count({ where });

        const statusRows = await tx.asset.groupBy({
          by: ['status'],
          where: scoped(),
          _count: { _all: true },
        });
        const lostOrDamaged = await count(
          scoped(NOT_RETIRED, { OR: [{ status: 'LOST' }, { condition: 'DAMAGED' }] }),
        );
        const warrantyExpiring = await count(
          scoped(NOT_RETIRED, bandWhere(input.today, 0, input.nearingDays)),
        );
        const warrantyExpired = await count(scoped(NOT_RETIRED, bandWhere(input.today, null, -1)));
        const warrantyBands: Record<WarrantyBand, number> = {
          expired: 0,
          days0To30: 0,
          days31To60: 0,
          days61To90: 0,
          over90: 0,
        };
        for (const band of WARRANTY_BANDS) {
          warrantyBands[band.band] = await count(
            scoped(NOT_RETIRED, bandWhere(input.today, band.minDays, band.maxDays)),
          );
        }
        const warrantyNotRecorded = await count(scoped(NOT_RETIRED, { warrantyEndDate: null }));

        const categoryRows = await tx.asset.groupBy({
          by: ['categoryId'],
          where: active,
          _count: { _all: true },
        });
        const departmentRows = await tx.asset.groupBy({
          by: ['departmentId'],
          where: active,
          _count: { _all: true },
        });
        const locationRows = await tx.asset.groupBy({
          by: ['locationId'],
          where: active,
          _count: { _all: true },
        });
        const categoryIds = categoryRows.map((row) => row.categoryId);
        const departmentIds = departmentRows.flatMap((row) =>
          row.departmentId === null ? [] : [row.departmentId],
        );
        const locationIds = locationRows.flatMap((row) =>
          row.locationId === null ? [] : [row.locationId],
        );
        const categories = await tx.assetCategory.findMany({
          where: { id: { in: categoryIds } },
          select: { id: true, name: true },
        });
        const departments = await tx.department.findMany({
          where: { id: { in: departmentIds } },
          select: { id: true, name: true },
        });
        const locations = await tx.location.findMany({
          where: { id: { in: locationIds } },
          select: { id: true, name: true },
        });

        // Grouped by day (at most 366 rows) and folded into months by the use case.
        const purchaseRows = await tx.asset.groupBy({
          by: ['purchaseDate'],
          where: scoped({
            purchaseDate: { gte: toDate(input.purchasesFrom), lt: toDate(input.purchasesUntil) },
          }),
          _count: { _all: true },
          _sum: { purchaseCost: true },
        });
        const withoutPurchaseDate = await count(scoped({ purchaseDate: null }));

        let maintenance: DashboardData['maintenance'] = null;
        if (input.maintenance !== null) {
          const open: Prisma.AssetMaintenanceRequestWhereInput = {
            AND: [
              maintenanceScopeWhere(input.maintenance.scope),
              { status: { in: OPEN_MAINTENANCE } },
            ],
          };
          const rows = await tx.assetMaintenanceRequest.groupBy({
            by: ['status'],
            where: open,
            _count: { _all: true },
          });
          const mineUserId = input.maintenance.mineUserId;
          maintenance = {
            statuses: rows.map((row) => ({ status: row.status, count: row._count._all })),
            mine:
              mineUserId === null
                ? null
                : await tx.assetMaintenanceRequest.count({
                    where: { AND: [open, { assignedToId: mineUserId }] },
                  }),
          };
        }

        return {
          statuses: statusRows.map((row) => ({ status: row.status, count: row._count._all })),
          lostOrDamaged,
          warrantyExpiring,
          warrantyExpired,
          warrantyBands,
          warrantyNotRecorded,
          categories: withNames(
            categoryRows.map((row) => ({ id: row.categoryId, count: row._count._all })),
            categories,
          ),
          departments: withNames(
            departmentRows.map((row) => ({ id: row.departmentId, count: row._count._all })),
            departments,
          ),
          locations: withNames(
            locationRows.map((row) => ({ id: row.locationId, count: row._count._all })),
            locations,
          ),
          purchaseDays: purchaseRows.flatMap((row) =>
            row.purchaseDate === null
              ? []
              : [
                  {
                    date: row.purchaseDate.toISOString().slice(0, 10),
                    count: row._count._all,
                    cost: row._sum.purchaseCost === null ? null : row._sum.purchaseCost.toFixed(2),
                  },
                ],
          ),
          withoutPurchaseDate,
          maintenance,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
