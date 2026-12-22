import type { ReactNode } from 'react';
import { BarChart, type BarDatum } from './charts';
import { DataTable } from './table';
import { Disclosure } from './layout';
import s from './dashboard.module.css';
import { StatusDonut } from './status-donut';

type Series = readonly BarDatum[];
const total = (rows: Series) => rows.reduce((sum, row) => sum + row.value, 0);
const count = new Intl.NumberFormat('en-GB');
function share(value: number, base: number) {
  return base
    ? new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 }).format(
        value / base,
      )
    : '0%';
}

export function DashboardGrid({
  children,
  variant,
}: {
  readonly children: ReactNode;
  readonly variant: 'overview' | 'health' | 'groups' | 'metrics';
}) {
  return <div className={s[variant]}>{children}</div>;
}

function Values({ title, data }: { readonly title: string; readonly data: Series }) {
  return (
    <Disclosure summary="View chart data">
      <DataTable
        caption={title}
        columns={[
          { header: 'Group', cell: (row) => row.label },
          { header: 'Assets', cell: (row) => row.value },
        ]}
        rows={data}
        rowKey={(row) => row.key}
      />
    </Disclosure>
  );
}

export function PurchaseTrend({ data }: { readonly data: Series }) {
  const step = Math.max(1, Math.ceil(Math.max(...data.map((d) => d.value)) / 4));
  const points = data
    .map((d, i) => `${((i + 0.5) * 100) / data.length},${100 - (d.value * 25) / step}`)
    .join(' ');
  return (
    <figure aria-label="Assets bought per month" className={s.trend}>
      <div className={s.legend}>
        <strong>{count.format(total(data))}</strong> assets purchased
      </div>
      <div className={s.plot}>
        {[4, 3, 2, 1, 0].map((tick) => (
          <div key={tick} className={s.tick} style={{ top: `${100 - tick * 25}%` }}>
            <span>{count.format(tick * step)}</span>
          </div>
        ))}
        {data.length > 0 && (
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            <defs>
              <linearGradient id="purchase-fill" x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".22" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
              </linearGradient>
            </defs>
            <polygon
              points={`${50 / data.length},100 ${points} ${100 - 50 / data.length},100`}
              fill="url(#purchase-fill)"
            />
            <polyline
              points={points}
              stroke="currentColor"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
              fill="none"
              strokeLinejoin="round"
            />
          </svg>
        )}
        {data.map((d) => (
          <div
            key={d.key}
            className={s.month}
            tabIndex={0}
            role="img"
            aria-label={`${d.label}, ${d.value} assets`}
          >
            <span className={s.point} style={{ bottom: `${(d.value * 25) / step}%` }} />
            <span className={s.label}>{d.label.slice(0, 3)}</span>
            <span className={s.tip}>
              {d.label} · {count.format(d.value)}
            </span>
          </div>
        ))}
      </div>
      <Values title="Assets bought per month" data={data} />
    </figure>
  );
}

export function StatusRing({ data }: { readonly data: Series }) {
  const sum = total(data);

  return (
    <figure aria-label="Assets by status">
      <div className={s.status}>
        <StatusDonut data={data} sum={sum} />
        <ul>
          {data.map((row) => (
            <li key={row.key} title={`${row.label} · ${share(row.value, sum)}`}>
              <i data-state={row.key} />
              {row.label}
              <b>{count.format(row.value)}</b>
            </li>
          ))}
        </ul>
      </div>
      <Values title="Assets by status" data={data} />
    </figure>
  );
}

export function RankedBars({ title, data }: { readonly title: string; readonly data: Series }) {
  return (
    <div className={s.ranked}>
      <BarChart
        title={title}
        data={[...data].sort((a, b) => b.value - a.value)}
        valueLabel="Assets"
      />
    </div>
  );
}
