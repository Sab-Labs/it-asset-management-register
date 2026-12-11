const ERROR = 'Enter 1 to 6 different whole numbers from 0 to 365, separated by commas.';
const MAX_DAYS = 6;
const MAX_DAY = 365;

export type ReminderDaysResult =
  { readonly ok: true; readonly days: number[] } | { readonly ok: false; readonly error: string };

/** Reads "90, 60, 30, 0" into days. Mirrors the API's rules so mistakes are caught before saving. */
export function parseReminderDays(text: string): ReminderDaysResult {
  const parts = text.split(',').map((part) => part.trim());
  // Digits only: no signs, decimals or empty items between commas.
  if (parts.length > MAX_DAYS || parts.some((part) => !/^\d{1,3}$/.test(part))) {
    return { ok: false, error: ERROR };
  }
  const days = parts.map(Number);
  if (days.some((day) => day > MAX_DAY) || new Set(days).size !== days.length) {
    return { ok: false, error: ERROR };
  }
  return { ok: true, days };
}

export function formatReminderDays(days: readonly number[]): string {
  return days.join(', ');
}
