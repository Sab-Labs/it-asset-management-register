import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { Icon } from './icons';

export interface Column<Row> {
  readonly header: string;
  readonly cell: (row: Row) => ReactNode;
  /** Visually de-emphasised, for secondary information. */
  readonly muted?: boolean;
  /** The row's main identifier, given the most weight. */
  readonly strong?: boolean;
  /** Codes such as asset tags, in a fixed-width face so they line up. */
  readonly code?: boolean;
}

export interface DataTableProps<Row> {
  readonly caption: string;
  readonly columns: readonly Column<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
}

export function DataTable<Row>({ caption, columns, rows, rowKey }: DataTableProps<Row>): ReactNode {
  return (
    <div className="border-border bg-card shadow-panel max-w-full overflow-x-auto rounded-xl border">
      <table className="min-w-full border-separate border-spacing-0 text-left text-sm tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.header}
                scope="col"
                className={cn(
                  'border-border bg-muted/50 h-10 border-b px-4 text-xs font-medium whitespace-nowrap',
                  'text-muted-foreground first:rounded-tl-xl last:rounded-tr-xl',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>td]:border-b-0">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="hover:bg-muted/40 transition-colors">
              {columns.map((column) => (
                <td
                  key={column.header}
                  className={cn(
                    'border-border/70 h-12 border-b px-4 py-2.5 align-middle',
                    column.muted === true ? 'text-muted-foreground' : 'text-foreground',
                    column.strong === true && 'font-medium',
                    column.code === true &&
                      'font-mono text-[0.78rem] tracking-tight whitespace-nowrap',
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface PaginationProps {
  readonly page: number;
  readonly totalPages: number;
  readonly totalItems: number;
  /** Builds the link for a page, keeping the current filters. */
  readonly hrefFor: (page: number) => string;
}

const PAGE_LINK =
  'inline-flex h-8 items-center gap-1 rounded-lg border border-input bg-background px-2.5 text-sm ' +
  'font-medium text-foreground shadow-xs transition-colors hover:bg-muted outline-none ' +
  'focus-visible:ring-[3px] focus-visible:ring-ring/45';
const PAGE_DISABLED =
  'inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-sm text-subtle-foreground';

export function Pagination({ page, totalPages, totalItems, hrefFor }: PaginationProps): ReactNode {
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 print:hidden"
    >
      <p className="text-muted-foreground text-sm tabular-nums">
        {totalItems === 1 ? '1 result' : `${String(totalItems)} results`}
        {totalPages > 1 ? ` · page ${String(page)} of ${String(totalPages)}` : ''}
      </p>
      {totalPages > 1 ? (
        <div className="flex gap-2">
          {page > 1 ? (
            <Link href={hrefFor(page - 1)} className={PAGE_LINK} rel="prev">
              <Icon name="chevronLeft" size="sm" />
              Previous
            </Link>
          ) : (
            <span className={PAGE_DISABLED} aria-disabled="true">
              <Icon name="chevronLeft" size="sm" />
              Previous
            </span>
          )}
          {page < totalPages ? (
            <Link href={hrefFor(page + 1)} className={PAGE_LINK} rel="next">
              Next
              <Icon name="chevronRight" size="sm" />
            </Link>
          ) : (
            <span className={PAGE_DISABLED} aria-disabled="true">
              Next
              <Icon name="chevronRight" size="sm" />
            </span>
          )}
        </div>
      ) : null}
    </nav>
  );
}
