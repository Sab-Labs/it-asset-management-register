import { badRequest, conflict } from '../common/app-error';
import { expiryOf } from '../warranty/warranty-rules';

export const LICENSE_TYPES = ['subscription', 'perpetual'] as const;
export type LicenseTypeCode = (typeof LICENSE_TYPES)[number];

export const LICENSE_STATES = ['active', 'expiring', 'expired', 'closed'] as const;
export type LicenseState = (typeof LICENSE_STATES)[number];

export const MAX_SEATS = 100_000;

/** What decides whether a licence can be used. Calendar dates are YYYY-MM-DD. */
export interface LicenseTerm {
  readonly isClosed: boolean;
  /** Null for a perpetual licence. */
  readonly expiryDate: string | null;
}

/** Worked out, never stored: "expiring" uses the organization's reminder days, as warranties do. */
export function licenseState(
  term: LicenseTerm,
  today: string,
  reminderDays: readonly number[],
): LicenseState {
  if (term.isClosed) return 'closed';
  if (term.expiryDate === null) return 'active';
  return expiryOf(term.expiryDate, today, reminderDays).state;
}

export function assertLicenseDates(
  type: LicenseTypeCode,
  startDate: string | null,
  expiryDate: string | null,
): void {
  if (type === 'subscription' && expiryDate === null) {
    throw badRequest('INVALID_LICENSE_DATES', 'A subscription needs an expiry date');
  }
  if (type === 'perpetual' && expiryDate !== null) {
    throw badRequest('INVALID_LICENSE_DATES', 'A perpetual licence has no expiry date');
  }
  if (startDate !== null && expiryDate !== null && expiryDate < startDate) {
    throw badRequest('INVALID_LICENSE_DATES', 'The licence cannot expire before it starts');
  }
}

/** The expiry day itself is still covered. */
export function assertSeatAssignable(
  term: LicenseTerm,
  today: string,
  totalSeats: number,
  usedSeats: number,
): void {
  if (term.isClosed) {
    throw conflict('LICENSE_CLOSED', 'This licence is closed');
  }
  if (term.expiryDate !== null && term.expiryDate < today) {
    throw conflict('LICENSE_EXPIRED', 'This licence has expired');
  }
  if (usedSeats >= totalSeats) {
    throw conflict('NO_SEATS_FREE', 'Every seat on this licence is in use');
  }
}

export function assertSeatTotal(totalSeats: number, usedSeats: number): void {
  if (totalSeats < usedSeats) {
    throw conflict('SEATS_IN_USE', 'More seats are in use than this. Release seats first');
  }
}
