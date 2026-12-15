import type { BarDatum } from '@/design-system';
import type { Dashboard, DashboardGroup, DashboardScope } from '@/lib/api-types';
import { STATUS_LABELS } from '@/features/assets/asset-format';

export const SCOPE_DESCRIPTIONS: Readonly<Record<DashboardScope, string>> = {
  organization: 'Figures for the whole organization.',
  department: 'Figures for your department and the assets its people hold.',
  own: 'Figures for the assets you hold.',
};

const WARRANTY_BANDS: readonly { key: keyof Dashboard['warranty']; label: string }[] = [
  { key: 'expired', label: 'Expired' },
  { key: 'days0To30', label: '0–30 days' },
  { key: 'days31To60', label: '31–60 days' },
  { key: 'days61To90', label: '61–90 days' },
  { key: 'over90', label: 'Over 90 days' },
  { key: 'notRecorded', label: 'Not recorded' },
];

export function statusBars(dashboard: Dashboard): BarDatum[] {
  return dashboard.statusOverview.map((row) => ({
    key: row.status,
    label: STATUS_LABELS[row.status],
    value: row.count,
  }));
}

/** Groups without a value (no department or location) are shown as "Not set". */
export function groupBars(groups: readonly DashboardGroup[]): BarDatum[] {
  return groups.map((group) => ({
    key: group.id ?? 'not-set',
    label: group.name ?? 'Not set',
    value: group.count,
  }));
}

export function warrantyBars(dashboard: Dashboard): BarDatum[] {
  return WARRANTY_BANDS.map((band) => ({
    key: band.key,
    label: band.label,
    value: dashboard.warranty[band.key],
  }));
}

/** "2026-12" → "Dec 2026", independent of the server's time zone. */
export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
}

export function procurementBars(dashboard: Dashboard): BarDatum[] {
  return dashboard.procurement.months.map((month) => ({
    key: month.month,
    label: monthLabel(month.month),
    value: month.count,
  }));
}
