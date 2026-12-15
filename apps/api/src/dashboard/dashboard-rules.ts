import type { AuthContext } from '../common/app-request';
import { ASSET_STATUSES } from '../assets/asset-rules';
import type { AssetStatusCode } from '../assets/asset-rules';
import { resolveMaintenanceScope } from '../maintenance-requests/maintenance-scope';
import type { MaintenanceScope } from '../maintenance-requests/maintenance-scope';

/** DSH-3: the 12 months up to the one containing `today` (YYYY-MM-DD), oldest first. */
export function procurementMonths(today: string): string[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return Array.from({ length: 12 }, (_, index) => {
    const offset = month - 12 + index;
    const shifted = new Date(Date.UTC(year, offset, 1));
    return shifted.toISOString().slice(0, 7);
  });
}

export interface PurchaseDay {
  /** YYYY-MM-DD. */
  readonly date: string;
  readonly count: number;
  /** Total purchase cost of the day as a decimal string, or null when none was recorded. */
  readonly cost: string | null;
}

export interface ProcurementMonth {
  readonly month: string;
  readonly count: number;
  readonly totalCost: string | null;
}

/** Costs arrive with exactly two decimals (toFixed(2)), so dropping the point gives cents. */
function toCents(value: string): bigint {
  return BigInt(value.replace('.', ''));
}

function fromCents(cents: bigint): string {
  const fraction = (cents % 100n).toString().padStart(2, '0');
  return `${(cents / 100n).toString()}.${fraction}`;
}

/**
 * Folds purchase days into the window's months, adding money in integer cents so sums are
 * exact. The cost is included only for organization-wide scope (DSH-3).
 */
export function foldProcurement(
  days: readonly PurchaseDay[],
  months: readonly string[],
  includeCost: boolean,
): ProcurementMonth[] {
  const totals = months.map((month) => ({ month, count: 0, cents: 0n }));
  for (const day of days) {
    const total = totals.find((candidate) => candidate.month === day.date.slice(0, 7));
    if (total !== undefined) {
      total.count += day.count;
      total.cents += day.cost === null ? 0n : toCents(day.cost);
    }
  }
  return totals.map((total) => ({
    month: total.month,
    count: total.count,
    totalCost: includeCost ? fromCents(total.cents) : null,
  }));
}

export type WarrantyBand = 'expired' | 'days0To30' | 'days31To60' | 'days61To90' | 'over90';

/** The warranty bands by days left; `maxDays` null means no upper bound. */
export const WARRANTY_BANDS: readonly {
  readonly band: WarrantyBand;
  readonly minDays: number | null;
  readonly maxDays: number | null;
}[] = [
  { band: 'expired', minDays: null, maxDays: -1 },
  { band: 'days0To30', minDays: 0, maxDays: 30 },
  { band: 'days31To60', minDays: 31, maxDays: 60 },
  { band: 'days61To90', minDays: 61, maxDays: 90 },
  { band: 'over90', minDays: 91, maxDays: null },
];

/** The bands are in ascending order, so the last one whose lower bound is reached wins. */
export function warrantyBand(daysLeft: number): WarrantyBand {
  let band: WarrantyBand = 'expired';
  for (const candidate of WARRANTY_BANDS) {
    if (candidate.minDays !== null && daysLeft >= candidate.minDays) {
      band = candidate.band;
    }
  }
  return band;
}

export interface StatusCount {
  readonly status: AssetStatusCode;
  readonly count: number;
}

/** A count for every status, zero when absent. */
export function statusCounts(groups: readonly StatusCount[]): Record<AssetStatusCode, number> {
  const counts: Record<AssetStatusCode, number> = {
    available: 0,
    reserved: 0,
    assigned: 0,
    pending_inspection: 0,
    maintenance: 0,
    retired: 0,
    lost: 0,
  };
  for (const group of groups) {
    counts[group.status] += group.count;
  }
  return counts;
}

/** Every status in a fixed order, so the chart never changes shape; missing ones are zero. */
export function statusOverview(groups: readonly StatusCount[]): StatusCount[] {
  const counts = statusCounts(groups);
  return ASSET_STATUSES.map((status) => ({ status, count: counts[status] }));
}

export interface MaintenanceAccess {
  readonly scope: MaintenanceScope;
  readonly includeMine: boolean;
}

/**
 * DSH-1: the maintenance panel for holders of a maintenance read permission, in their
 * maintenance scope; "assigned to me" for those who work on tickets. Null for everyone else.
 */
export function maintenanceAccess(auth: AuthContext): MaintenanceAccess | null {
  if (
    !auth.permissions.has('maintenance.read') &&
    !auth.permissions.has('maintenance.read.department')
  ) {
    return null;
  }
  return {
    scope: resolveMaintenanceScope(auth),
    includeMine: auth.permissions.has('maintenance.work'),
  };
}

/** The first day of the procurement window and the first day after it, for a date-range query. */
export function procurementWindow(today: string): { from: string; until: string } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const firstOf = (offset: number): string =>
    new Date(Date.UTC(year, offset, 1)).toISOString().slice(0, 10);
  // Date.UTC months count from 0, so the 1-based month number is already the next month.
  return { from: firstOf(month - 12), until: firstOf(month) };
}

export interface NamedCount {
  readonly id: string | null;
  readonly name: string | null;
  readonly count: number;
}

/** Largest first, then by name; the "Not set" group (no name) comes last among equals. */
export function sortGroups<T extends NamedCount>(groups: readonly T[]): T[] {
  return [...groups].sort((left, right) => {
    if (left.count !== right.count) {
      return right.count - left.count;
    }
    if (left.name === null || right.name === null) {
      return (left.name === null ? 1 : 0) - (right.name === null ? 1 : 0);
    }
    return left.name.localeCompare(right.name);
  });
}
