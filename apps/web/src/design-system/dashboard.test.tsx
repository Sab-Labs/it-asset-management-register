import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PurchaseTrend, RankedBars, StatusRing } from './dashboard';
import { shareOfTotal } from './status-donut';

afterEach(() => {
  cleanup();
});

describe('PurchaseTrend', () => {
  it('totals the purchases and names every month with its value', () => {
    render(
      <PurchaseTrend
        data={[
          { key: '2026-11', label: 'Nov 2026', value: 1000 },
          { key: '2026-12', label: 'Dec 2026', value: 234 },
        ]}
      />,
    );

    const figure = screen.getByRole('figure', { name: 'Assets bought per month' });
    expect(within(figure).getByText('1,234')).toBeTruthy();
    expect(within(figure).getByRole('img', { name: 'Nov 2026, 1000 assets' })).toBeTruthy();
    expect(within(figure).getByRole('img', { name: 'Dec 2026, 234 assets' })).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Assets bought per month' })).toBeTruthy();
  });

  it.each([
    ['every month is zero', [{ key: '2026-12', label: 'Dec 2026', value: 0 }]],
    ['there are no months', []],
  ])('draws no invalid coordinates when %s', (_case, data) => {
    const { container } = render(<PurchaseTrend data={data} />);

    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });
});

describe('StatusRing', () => {
  it('lists every status with its value, not colour alone', () => {
    render(
      <StatusRing
        data={[
          { key: 'available', label: 'Available', value: 3 },
          { key: 'lost', label: 'Lost', value: 1 },
        ]}
      />,
    );

    const items = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(items).toEqual(['Available3', 'Lost1']);
    expect(screen.getByTitle('Available · 75%')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Assets by status' })).toBeTruthy();
  });

  it('draws no invalid segments when every value is zero', () => {
    const { container } = render(
      <StatusRing data={[{ key: 'available', label: 'Available', value: 0 }]} />,
    );

    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it('shows the status, count and share of a segment while the pointer is on it', () => {
    const { container } = render(
      <StatusRing
        data={[
          { key: 'available', label: 'Available', value: 2 },
          { key: 'assigned', label: 'Assigned', value: 1 },
        ]}
      />,
    );
    const segment = container.querySelector('circle[data-state="assigned"]');
    if (segment === null) throw new Error('segment missing');

    expect(screen.queryByTestId('status-tooltip')).toBeNull();
    fireEvent.pointerEnter(segment, { clientX: 10, clientY: 20 });
    const tooltip = screen.getByTestId('status-tooltip');
    expect(tooltip.textContent).toBe('Assigned1 asset33.33%');

    fireEvent.pointerLeave(segment);
    expect(screen.queryByTestId('status-tooltip')).toBeNull();
  });
});

describe('shareOfTotal', () => {
  it.each([
    [1, 3, '33.33%'],
    [2, 3, '66.67%'],
    [86, 150, '57.33%'],
    [150, 150, '100.00%'],
    [0, 150, '0.00%'],
    [1, 8, '12.50%'],
  ])('%i of %i is %s', (value, total, expected) => {
    expect(shareOfTotal(value, total)).toBe(expected);
  });

  it('is 0.00% when there are no assets at all', () => {
    expect(shareOfTotal(0, 0)).toBe('0.00%');
  });
});

describe('RankedBars', () => {
  it('orders groups from largest to smallest', () => {
    render(
      <RankedBars
        title="Assets by category"
        data={[
          { key: 'a', label: 'Printers', value: 1 },
          { key: 'b', label: 'Laptops', value: 5 },
        ]}
      />,
    );

    expect(screen.getAllByTestId('bar').map((bar) => bar.title)).toEqual([
      'Laptops: 5',
      'Printers: 1',
    ]);
  });
});
