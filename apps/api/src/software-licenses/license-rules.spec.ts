import { AppError } from '../common/app-error';
import {
  assertLicenseDates,
  assertSeatAssignable,
  assertSeatTotal,
  licenseState,
} from './license-rules';

const TODAY = '2026-12-21';
const REMINDERS = [90, 60, 30, 0];
/** Runs a rule that should refuse and returns the stable code it refused with. */
function refusal(rule: () => void): unknown {
  try {
    rule();
  } catch (error) {
    return error instanceof AppError ? error.code : error;
  }
  return 'accepted';
}

const open = (expiryDate: string | null) => ({ isClosed: false, expiryDate });

describe('licenseState', () => {
  it.each([
    ['no expiry', null, 'active'],
    ['91 days left', '2027-03-22', 'active'],
    ['90 days left', '2027-03-21', 'expiring'],
    ['the expiry day', '2026-12-21', 'expiring'],
    ['the day after', '2026-12-20', 'expired'],
  ])('with %s', (_label, expiryDate, expected) => {
    expect(licenseState(open(expiryDate), TODAY, REMINDERS)).toBe(expected);
  });

  it('shows a closed licence as closed whatever its expiry', () => {
    for (const expiryDate of [null, '2026-12-20', '2027-12-31']) {
      expect(licenseState({ isClosed: true, expiryDate }, TODAY, REMINDERS)).toBe('closed');
    }
  });
});

describe('assertLicenseDates', () => {
  it.each([
    ['a subscription without an expiry', 'subscription', null, null],
    ['a perpetual licence with an expiry', 'perpetual', null, '2027-01-01'],
    ['an expiry before the start', 'subscription', '2027-01-02', '2027-01-01'],
  ] as const)('refuses %s', (_label, type, start, expiry) => {
    expect(
      refusal(() => {
        assertLicenseDates(type, start, expiry);
      }),
    ).toBe('INVALID_LICENSE_DATES');
  });

  it('accepts the same day, no start, and a perpetual licence without an expiry', () => {
    assertLicenseDates('subscription', '2027-01-01', '2027-01-01');
    assertLicenseDates('subscription', null, '2027-01-01');
    assertLicenseDates('perpetual', '2027-01-01', null);
  });
});

describe('assertSeatAssignable', () => {
  it.each([
    ['LICENSE_CLOSED', { isClosed: true, expiryDate: '2026-12-20' }, 5],
    ['LICENSE_EXPIRED', open('2026-12-20'), 5],
    ['NO_SEATS_FREE', open('2027-12-31'), 5],
  ])('refuses with %s, the first reason that applies', (code, term, used) => {
    expect(
      refusal(() => {
        assertSeatAssignable(term, TODAY, 5, used);
      }),
    ).toBe(code);
  });

  it('accepts the last seat on the expiry day', () => {
    assertSeatAssignable(open(TODAY), TODAY, 5, 4);
    assertSeatAssignable(open(null), TODAY, 5, 4);
  });
});

describe('assertSeatTotal', () => {
  it('refuses fewer seats than are in use', () => {
    expect(
      refusal(() => {
        assertSeatTotal(4, 5);
      }),
    ).toBe('SEATS_IN_USE');
    assertSeatTotal(5, 5);
  });
});
