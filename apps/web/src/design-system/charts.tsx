import type { ReactNode } from 'react';
import { cn } from './cn';
import { Icon } from './icons';
import type { IconName } from './icons';
import { DataTable } from './table';

/** Amber asks for attention; red marks something overdue. Always shown with text, never alone. */
export type StatAlertTone = 'attention' | 'critical';

export interface StatAlert {
  readonly tone: StatAlertTone;
  /** Says in words what the colour means, such as "Renew soon". */
  readonly text: string;
}

const ALERT_NOTE: Record<StatAlertTone, string> = {
  attention: 'bg-warning-soft text-warning-foreground ring-warning/20',
  critical: 'bg-danger-soft text-danger-foreground ring-danger/20',
};

const ALERT_DOT: Record<StatAlertTone, string> = {
  attention: 'bg-warning',
  critical: 'bg-danger',
};

export interface StatTileProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: string;
  /** `primary` for the few figures a page leads with; `compact` for supporting ones. */
  readonly size?: 'primary' | 'standard' | 'compact';
  readonly alert?: StatAlert;
  /** A decorative icon beside the label, for the few figures a page leads with. */
  readonly icon?: IconName;
}

/** One headline figure. A single number needs no chart. */
export function StatTile({
  label,
  value,
  hint,
  size = 'standard',
  alert,
  icon,
}: StatTileProps): ReactNode {
  return (
    <div
      className={cn(
        'relative flex min-w-0 flex-col rounded-xl',
        size === 'primary'
          ? 'border-border bg-card shadow-panel border p-5'
          : size === 'compact'
            ? 'bg-muted/60 px-4 py-3'
            : 'border-border bg-card shadow-panel border p-4',
      )}
    >
      <dt
        className={cn(
          'text-muted-foreground flex min-w-0 items-center justify-between gap-2 font-medium',
          size === 'compact' ? 'text-xs' : 'text-[0.8125rem]',
        )}
      >
        <span className="truncate">{label}</span>
        {icon === undefined ? null : (
          <span className="bg-muted text-foreground/60 flex size-7 shrink-0 items-center justify-center rounded-lg">
            <Icon name={icon} />
          </span>
        )}
      </dt>
      <dd
        className={cn(
          'text-foreground font-semibold tracking-[-0.025em] tabular-nums',
          size === 'primary'
            ? 'mt-2 text-[2rem] leading-none'
            : size === 'compact'
              ? 'mt-1 text-xl leading-tight'
              : 'mt-2 text-2xl leading-none',
        )}
      >
        {value}
      </dd>
      {alert === undefined ? null : (
        <dd className="mt-3">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
              ALERT_NOTE[alert.tone],
            )}
          >
            <span
              aria-hidden="true"
              className={cn('size-1.5 rounded-full', ALERT_DOT[alert.tone])}
            />
            {alert.text}
          </span>
        </dd>
      )}
      {hint === undefined ? null : <dd className="text-muted-foreground mt-2 text-xs">{hint}</dd>}
    </div>
  );
}

export function StatGrid({
  children,
  size = 'standard',
  inCard = false,
}: {
  readonly children: ReactNode;
  /** Match the tiles: `primary` gives four wide tiles, `compact` a dense row. */
  readonly size?: 'primary' | 'standard' | 'compact';
  /** Inside a narrow card: two columns at every width, so labels are not cut short. */
  readonly inCard?: boolean;
}): ReactNode {
  return (
    <dl
      className={cn(
        'grid',
        inCard
          ? 'grid-cols-2 gap-2'
          : size === 'primary'
            ? 'grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4'
            : size === 'compact'
              ? 'grid-cols-2 gap-3 md:grid-cols-4'
              : 'grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4',
      )}
    >
      {children}
    </dl>
  );
}

export interface BarDatum {
  readonly key: string;
  readonly label: string;
  readonly value: number;
}

export interface BarChartProps {
  /** Names the chart for assistive technology and captions its table. */
  readonly title: string;
  readonly data: readonly BarDatum[];
  /** Header of the value column in the table alternative. */
  readonly valueLabel?: string;
}

/**
 * Horizontal bars for one series: one hue, lengths relative to the largest value, the value
 * written beside each bar and a hover title on it. Bars never carry meaning by colour alone,
 * and the same figures are available as a table.
 */
export function BarChart({ title, data, valueLabel = 'Count' }: BarChartProps): ReactNode {
  const largest = Math.max(0, ...data.map((datum) => datum.value));
  return (
    <figure aria-label={title} className="space-y-4">
      <ul className="space-y-2.5">
        {data.map((datum) => {
          const width = largest === 0 ? 0 : (datum.value / largest) * 100;
          return (
            <li
              key={datum.key}
              className="grid grid-cols-[minmax(5rem,9rem)_minmax(0,1fr)_2.5rem] items-center gap-3"
            >
              <span className="text-foreground/80 truncate text-sm" title={datum.label}>
                {datum.label}
              </span>
              <span className="bg-muted h-2 overflow-hidden rounded-full">
                <span
                  data-testid="bar"
                  title={`${datum.label}: ${String(datum.value)}`}
                  className={cn(
                    'block h-2 rounded-full transition-[width] duration-500',
                    datum.value === 0 ? 'bg-transparent' : 'bg-accent',
                  )}
                  style={{ width: `${String(width)}%` }}
                />
              </span>
              <span
                className={cn(
                  'text-right text-sm font-medium tabular-nums',
                  datum.value === 0 ? 'text-subtle-foreground' : 'text-foreground',
                )}
              >
                {datum.value}
              </span>
            </li>
          );
        })}
      </ul>
      <details className="group text-sm">
        <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/45 inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-xs font-medium outline-none focus-visible:ring-[3px] [&::-webkit-details-marker]:hidden">
          <span className="transition-transform group-open:rotate-90">
            <Icon name="chevronRight" size="sm" />
          </span>
          Show as table
        </summary>
        <div className="mt-3">
          <DataTable
            caption={title}
            columns={[
              { header: 'Item', cell: (datum: BarDatum) => datum.label },
              { header: valueLabel, cell: (datum: BarDatum) => datum.value },
            ]}
            rows={data}
            rowKey={(datum) => datum.key}
          />
        </div>
      </details>
    </figure>
  );
}
