import { badRequest } from '../common/app-error';

/** Where a warranty or contract stands against today (BR-26). */
export type ExpiryState = 'active' | 'expiring' | 'expired';

export interface Expiry {
  readonly state: ExpiryState;
  /** End date minus today, in whole days; negative once expired. */
  readonly daysLeft: number;
  /** For an expiring item, the reminder interval it falls in; 0 on the expiry day. */
  readonly reminderDay: number | null;
}

export interface DateRange {
  readonly startDate: string;
  readonly endDate: string;
}

const DAY_MS = 86_400_000;

/** Calendar dates are YYYY-MM-DD; they are compared as UTC midnights, so no time zone shifts them. */
function toUtcMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

export function addDays(date: string, days: number): string {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The largest reminder interval, or 0 (the expiry day itself) when none is configured. */
export function windowDays(reminderDays: readonly number[]): number {
  return Math.max(0, ...reminderDays);
}

/**
 * "Nearing expiry" means the end date falls within the configured intervals (BR-26): from today
 * up to the largest interval ahead. The expiry day itself is still within the warranty.
 */
export function expiryOf(endDate: string, today: string, reminderDays: readonly number[]): Expiry {
  const daysLeft = daysBetween(today, endDate);
  if (daysLeft < 0) return { state: 'expired', daysLeft, reminderDay: null };
  if (daysLeft > windowDays(reminderDays)) return { state: 'active', daysLeft, reminderDay: null };
  const reminderDay = Math.min(...[0, ...reminderDays].filter((day) => day >= daysLeft));
  return { state: 'expiring', daysLeft, reminderDay };
}

/** End-date bounds for the expiry views, both inclusive. */
export function expiryWindow(
  state: 'expiring' | 'expired',
  today: string,
  reminderDays: readonly number[],
): { readonly from?: string; readonly to: string } {
  if (state === 'expired') return { to: addDays(today, -1) };
  return { from: today, to: addDays(today, windowDays(reminderDays)) };
}

/** Two inclusive date ranges overlap when each starts on or before the other ends. */
export function rangesOverlap(first: DateRange, second: DateRange): boolean {
  return first.startDate <= second.endDate && second.startDate <= first.endDate;
}

export function assertContractDates(startDate: string, endDate: string): void {
  if (endDate < startDate) {
    throw badRequest('INVALID_CONTRACT_DATES', 'The contract cannot end before it starts.');
  }
}
