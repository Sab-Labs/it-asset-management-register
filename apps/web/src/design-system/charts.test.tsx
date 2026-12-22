import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BarChart, StatGrid, StatTile } from './charts';

afterEach(() => {
  cleanup();
});

describe('BarChart (DSH-F06)', () => {
  const data = [
    { key: 'a', label: 'Available', value: 4 },
    { key: 'b', label: 'Assigned', value: 2 },
    { key: 'c', label: 'Lost', value: 0 },
  ];

  it('sizes bars against the largest value and writes each value beside its bar', () => {
    render(<BarChart title="Assets by status" data={data} />);

    const figure = screen.getByRole('figure', { name: 'Assets by status' });
    const bars = within(figure).getAllByTestId('bar');
    expect(bars.map((bar) => bar.style.width)).toEqual(['100%', '50%', '0%']);
    expect(bars[1]?.getAttribute('title')).toBe('Assigned: 2');
    expect(within(figure).getAllByText('4').length).toBeGreaterThan(0);
  });

  it('offers the same figures as a captioned table', () => {
    render(<BarChart title="Assets by status" data={data} valueLabel="Assets" />);

    const table = screen.getByRole('table', { name: 'Assets by status' });
    expect(within(table).getByRole('columnheader', { name: 'Assets' })).toBeTruthy();
    expect(within(table).getAllByRole('row')).toHaveLength(4);
  });

  it('draws no bar lengths when every value is zero', () => {
    render(<BarChart title="Empty" data={[{ key: 'x', label: 'None', value: 0 }]} />);

    expect(screen.getByTestId('bar').style.width).toBe('0%');
    expect(screen.getByRole('columnheader', { name: 'Count' })).toBeTruthy();
  });
});

describe('StatTile', () => {
  it('shows a label, a value and an optional hint as a description list', () => {
    render(
      <StatGrid>
        <StatTile label="Total assets" value={8} hint="Including retired" />
        <StatTile label="Available" value={2} />
      </StatGrid>,
    );

    expect(screen.getAllByRole('term').map((item) => item.textContent)).toEqual([
      'Total assets',
      'Available',
    ]);
    expect(screen.getByText('Including retired')).toBeTruthy();
    expect(screen.getAllByRole('definition').map((item) => item.textContent)).toEqual([
      '8',
      'Including retired',
      '2',
    ]);
  });
});

describe('StatTile attention states', () => {
  it('always says in words why a figure is highlighted', () => {
    render(
      <StatGrid size="primary">
        <StatTile
          size="primary"
          label="Warranty expiring"
          value={4}
          hint="Within the reminder window"
          alert={{ tone: 'attention', text: 'Renew or replace soon' }}
        />
        <StatTile
          size="compact"
          label="Warranty expired"
          value={1}
          alert={{ tone: 'critical', text: 'Out of warranty' }}
        />
      </StatGrid>,
    );

    const values = screen.getAllByRole('definition').map((value) => value.textContent);
    expect(values).toEqual([
      '4',
      'Renew or replace soon',
      'Within the reminder window',
      '1',
      'Out of warranty',
    ]);
  });

  it('shows only the label and value when nothing needs attention', () => {
    render(
      <StatGrid size="compact">
        <StatTile size="compact" label="Available" value={3} />
      </StatGrid>,
    );

    expect(screen.getByRole('term').textContent).toBe('Available');
    expect(screen.getAllByRole('definition').map((value) => value.textContent)).toEqual(['3']);
  });
});
