import {
  addDays,
  assertContractDates,
  daysBetween,
  expiryOf,
  expiryWindow,
  rangesOverlap,
} from './warranty-rules';

const DEFAULT_DAYS = [90, 60, 30, 0];
const TODAY = '2026-12-14';

describe('daysBetween and addDays', () => {
  it.each([
    ['2026-12-14', '2026-12-14', 0],
    ['2026-12-14', '2026-12-15', 1],
    ['2026-12-14', '2026-12-13', -1],
    ['2026-01-31', '2026-02-01', 1],
    ['2028-02-28', '2028-03-01', 2],
    ['2027-02-28', '2027-03-01', 1],
    ['2026-12-31', '2027-01-01', 1],
  ])('counts %s to %s as %i days', (from, to, days) => {
    expect(daysBetween(from, to)).toBe(days);
    expect(addDays(from, days)).toBe(to);
  });
});

describe('expiryOf (BR-26)', () => {
  it.each([
    [91, 'active', null],
    [90, 'expiring', 90],
    [75, 'expiring', 90],
    [60, 'expiring', 60],
    [31, 'expiring', 60],
    [30, 'expiring', 30],
    [1, 'expiring', 30],
    [0, 'expiring', 0],
    [-1, 'expired', null],
  ])('%i days left with 90/60/30/0 is %s (interval %p)', (left, state, reminderDay) => {
    expect(expiryOf(addDays(TODAY, left), TODAY, DEFAULT_DAYS)).toEqual({
      state,
      daysLeft: left,
      reminderDay,
    });
  });

  it('accepts intervals in any order and custom values', () => {
    expect(expiryOf(addDays(TODAY, 10), TODAY, [7, 14, 45])).toEqual({
      state: 'expiring',
      daysLeft: 10,
      reminderDay: 14,
    });
    expect(expiryOf(addDays(TODAY, 46), TODAY, [7, 14, 45]).state).toBe('active');
  });

  it('with no intervals, warns only on the expiry day', () => {
    expect(expiryOf(TODAY, TODAY, [])).toEqual({ state: 'expiring', daysLeft: 0, reminderDay: 0 });
    expect(expiryOf(addDays(TODAY, 1), TODAY, []).state).toBe('active');
    expect(expiryOf(addDays(TODAY, -1), TODAY, []).state).toBe('expired');
  });

  it('with only positive intervals, still names the expiry day as interval 0', () => {
    expect(expiryOf(TODAY, TODAY, [30])).toEqual({
      state: 'expiring',
      daysLeft: 0,
      reminderDay: 0,
    });
  });
});

describe('expiryWindow', () => {
  it('expiring runs from today to today plus the largest interval', () => {
    expect(expiryWindow('expiring', TODAY, DEFAULT_DAYS)).toEqual({
      from: TODAY,
      to: addDays(TODAY, 90),
    });
    expect(expiryWindow('expiring', TODAY, [])).toEqual({ from: TODAY, to: TODAY });
  });

  it('expired is everything before today', () => {
    expect(expiryWindow('expired', TODAY, DEFAULT_DAYS)).toEqual({ to: addDays(TODAY, -1) });
  });
});

describe('rangesOverlap', () => {
  const contract = { startDate: '2026-01-01', endDate: '2026-12-31' };

  it.each([
    ['sharing one day at the end', '2026-12-31', '2027-12-30', true],
    ['sharing one day at the start', '2025-01-01', '2026-01-01', true],
    ['contained', '2026-03-01', '2026-04-01', true],
    ['containing', '2025-01-01', '2027-01-01', true],
    ['starting the next day', '2027-01-01', '2027-12-31', false],
    ['ending the day before', '2025-01-01', '2025-12-31', false],
  ])('%s: %s to %s overlaps = %p', (_label, startDate, endDate, overlaps) => {
    expect(rangesOverlap(contract, { startDate, endDate })).toBe(overlaps);
    expect(rangesOverlap({ startDate, endDate }, contract)).toBe(overlaps);
  });
});

function thrown(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the action to throw');
}

describe('assertContractDates', () => {
  it('accepts a same-day contract and refuses an end before the start', () => {
    expect(() => {
      assertContractDates('2026-01-01', '2026-01-01');
    }).not.toThrow();
    expect(
      thrown(() => {
        assertContractDates('2026-01-02', '2026-01-01');
      }),
    ).toMatchObject({ code: 'INVALID_CONTRACT_DATES', status: 400 });
  });
});
