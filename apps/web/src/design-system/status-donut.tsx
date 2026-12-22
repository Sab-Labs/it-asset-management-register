'use client';

import { useState } from 'react';
import type { PointerEvent } from 'react';
import type { BarDatum } from './charts';
import s from './dashboard.module.css';

const count = new Intl.NumberFormat('en-GB');
const total = (rows: readonly BarDatum[]) => rows.reduce((sum, row) => sum + row.value, 0);
const twoDecimals = new Intl.NumberFormat('en-GB', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** (value / total) × 100 to two decimals; with no assets every share is 0.00%. */
export function shareOfTotal(value: number, total: number): string {
  return `${twoDecimals.format(total > 0 ? (value / total) * 100 : 0)}%`;
}

interface Hovered {
  readonly row: BarDatum;
  readonly x: number;
  readonly y: number;
}

/**
 * The ring of the Asset status chart. Hovering a segment shows its status, count and share. The
 * same values are in the legend and the data table beside it, so the ring stays hidden from
 * assistive technology and the tooltip is a pointer convenience only.
 */
export function StatusDonut({
  data,
  sum,
}: {
  readonly data: readonly BarDatum[];
  readonly sum: number;
}) {
  const [hovered, setHovered] = useState<Hovered | null>(null);

  const follow = (row: BarDatum) => (event: PointerEvent<SVGCircleElement>) => {
    const svg = event.currentTarget.ownerSVGElement;
    const box = svg?.getBoundingClientRect();
    setHovered({
      row,
      x: event.clientX - (box?.left ?? 0),
      y: event.clientY - (box?.top ?? 0),
    });
  };

  return (
    <div className={s.donut} aria-hidden="true">
      <svg viewBox="0 0 120 120">
        {data.map((row, index) => {
          const width = sum ? (100 * row.value) / sum : 0;
          const offset = sum ? (100 * total(data.slice(0, index))) / sum : 0;
          const gap = Math.min(width * 0.12, width === 100 ? 0 : 0.65);
          return (
            <circle
              key={row.key}
              data-state={row.key}
              cx="60"
              cy="60"
              r="50"
              pathLength="100"
              strokeDasharray={`${width - gap} ${100 - width + gap}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 60 60)"
              stroke="currentColor"
              strokeWidth="14"
              fill="none"
              onPointerEnter={follow(row)}
              onPointerMove={follow(row)}
              onPointerLeave={() => {
                setHovered(null);
              }}
            />
          );
        })}
      </svg>
      <div>
        <strong>{count.format(sum)}</strong>Assets
      </div>
      {hovered !== null && (
        <div
          data-testid="status-tooltip"
          className={s.tooltip}
          style={{ left: hovered.x, top: hovered.y }}
        >
          <span>
            <i data-state={hovered.row.key} />
            {hovered.row.label}
          </span>
          <span>
            {count.format(hovered.row.value)} {hovered.row.value === 1 ? 'asset' : 'assets'}
          </span>
          <b>{shareOfTotal(hovered.row.value, sum)}</b>
        </div>
      )}
    </div>
  );
}
