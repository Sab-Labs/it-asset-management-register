import type { ReactNode } from 'react';
import { DataTable } from './table';

/** One headline figure. A single number needs no chart. */
export function StatTile({
  label,
  value,
  hint,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: string;
}): ReactNode {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <dt className="text-xs font-semibold tracking-wide text-slate-600 uppercase">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{value}</dd>
      {hint === undefined ? null : <dd className="mt-1 text-xs text-slate-500">{hint}</dd>}
    </div>
  );
}

export function StatGrid({ children }: { readonly children: ReactNode }): ReactNode {
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{children}</dl>;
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
    <figure aria-label={title} className="space-y-3">
      <ul className="space-y-1.5">
        {data.map((datum) => {
          const width = largest === 0 ? 0 : (datum.value / largest) * 100;
          return (
            <li
              key={datum.key}
              className="grid grid-cols-[minmax(6rem,10rem)_1fr_3rem] items-center gap-3"
            >
              <span className="truncate text-sm text-slate-700">{datum.label}</span>
              <span className="h-3 rounded-r bg-slate-100">
                <span
                  data-testid="bar"
                  title={`${datum.label}: ${String(datum.value)}`}
                  className="block h-3 rounded-r bg-blue-600"
                  style={{ width: `${String(width)}%` }}
                />
              </span>
              <span className="text-right text-sm text-slate-900 tabular-nums">{datum.value}</span>
            </li>
          );
        })}
      </ul>
      <details className="text-sm text-slate-700">
        <summary className="cursor-pointer text-slate-600">Show as table</summary>
        <div className="mt-2">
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
