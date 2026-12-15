import { formatDate, formatMoney, STATUS_LABELS } from '@/features/assets/asset-format';
import type { ReportCell, ReportColumn } from '@/lib/api-types';
import { toQuery } from '@/lib/query';

/** The API refuses larger exports with EXPORT_TOO_LARGE (RPT-1). */
export const REPORT_EXPORT_LIMIT = 5000;

/** The filters every report accepts, in the order the filter bar shows them. */
export const REPORT_FILTERS = [
  'dateFrom',
  'dateTo',
  'categoryId',
  'departmentId',
  'locationId',
  'status',
] as const;

export type ReportFilters = Partial<Record<(typeof REPORT_FILTERS)[number], string>>;

export const STATUS_OPTIONS = Object.entries(STATUS_LABELS);

export function formatCell(column: ReportColumn, value: ReportCell, currency: string): string {
  if (value === null) return '—';
  switch (column.type) {
    case 'date':
      return formatDate(String(value));
    case 'money':
      return formatMoney(String(value), currency);
    case 'number':
    case 'text':
      return String(value);
  }
}

/** Both dates are YYYY-MM-DD from date inputs, so text order is date order. */
export function isReversedRange(filters: ReportFilters): boolean {
  const { dateFrom, dateTo } = filters;
  return dateFrom !== undefined && dateTo !== undefined && dateFrom > dateTo;
}

export function reportHref(id: string, filters: ReportFilters, page?: number): string {
  return `/reports/${encodeURIComponent(id)}${toQuery({ ...filters, page })}`;
}

/** The same filters as the screen, through the same-origin API path; downloaded by the browser. */
export function reportExportHref(
  id: string,
  filters: ReportFilters,
  format: 'csv' | 'xlsx',
): string {
  return `/api/v1/reports/${encodeURIComponent(id)}/export${toQuery({ ...filters, format })}`;
}
