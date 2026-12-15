import { describe, expect, it } from 'vitest';
import { groupBars, monthLabel } from './dashboard-format';

describe('dashboard format', () => {
  it('labels a month without depending on the time zone', () => {
    expect(monthLabel('2026-01')).toBe('Jan 2026');
    expect(monthLabel('2026-12')).toBe('Dec 2026');
  });

  it('shows groups without a value as "Not set"', () => {
    expect(
      groupBars([
        { id: 'd1', name: 'Finance', count: 2 },
        { id: null, name: null, count: 1 },
      ]),
    ).toEqual([
      { key: 'd1', label: 'Finance', value: 2 },
      { key: 'not-set', label: 'Not set', value: 1 },
    ]);
  });
});
