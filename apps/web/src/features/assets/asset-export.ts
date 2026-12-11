import { toQuery } from '@/lib/query';

/** The API refuses larger exports with EXPORT_TOO_LARGE. */
export const EXPORT_LIMIT = 5000;

/** The CSV export of the filters the list shows, through the same-origin API path. */
export function exportHref(filters: Readonly<Record<string, string | undefined>>): string {
  return `/api/v1/assets/export${toQuery(filters)}`;
}
