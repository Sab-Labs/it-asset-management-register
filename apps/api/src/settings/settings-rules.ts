import { badRequest } from '../common/app-error';

/** The editable organization settings, as the API and the database hold them. */
export interface SettingsValues {
  readonly name: string;
  readonly currency: string;
  readonly timeZone: string;
  readonly assetTagPrefix: string;
  readonly allocationApprovalEnabled: boolean;
  readonly warrantyReminderDays: readonly number[];
}

export const MAX_SETTINGS_NAME_LENGTH = 200;
export const MAX_TIME_ZONE_LENGTH = 64;
export const ASSET_TAG_PREFIX_PATTERN = /^[A-Z0-9]{1,10}$/;
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;
export const MIN_REMINDER_DAY = 0;
export const MAX_REMINDER_DAY = 365;
export const MAX_REMINDER_DAYS = 6;

/** Field order used in audit metadata, so two identical changes always read the same. */
const FIELD_ORDER = [
  'name',
  'currency',
  'timeZone',
  'assetTagPrefix',
  'allocationApprovalEnabled',
  'warrantyReminderDays',
] as const satisfies readonly (keyof SettingsValues)[];

export type SettingsField = (typeof FIELD_ORDER)[number];

const KNOWN_CURRENCIES: ReadonlySet<string> = new Set(Intl.supportedValuesOf('currency'));

/**
 * Canonical IANA names only: "Area/City" (or three parts) and "UTC". Abbreviations such as EST,
 * offsets and lower-case spellings are refused even though Intl would accept them, so the stored
 * value is always one every runtime and the database understand the same way.
 */
const TIME_ZONE_SHAPE = /^(UTC|[A-Z][A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2})$/;

export function isKnownCurrency(code: string): boolean {
  return CURRENCY_PATTERN.test(code) && KNOWN_CURRENCIES.has(code);
}

export function isKnownTimeZone(zone: string): boolean {
  if (zone.length > MAX_TIME_ZONE_LENGTH || !TIME_ZONE_SHAPE.test(zone)) {
    return false;
  }
  try {
    // Throws a RangeError for a name the runtime's time-zone database does not hold.
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Furthest day first, so reminders read in the order they go out. Never mutates its input. */
export function normalizeReminderDays(days: readonly number[]): number[] {
  if (new Set(days).size !== days.length) {
    throw badRequest('INVALID_REMINDER_DAYS', 'Each warranty reminder day may appear only once.');
  }
  return [...days].sort((a, b) => b - a);
}

function sameDays(a: readonly number[], b: readonly number[]): boolean {
  const left = [...a].sort((x, y) => x - y);
  const right = [...b].sort((x, y) => x - y);
  return left.length === right.length && left.every((day, index) => day === right[index]);
}

/** The fields whose value differs; the order of reminder days does not count as a change. */
export function changedFields(current: SettingsValues, next: SettingsValues): SettingsField[] {
  return FIELD_ORDER.filter((field) => {
    if (field === 'warrantyReminderDays') {
      return !sameDays(current.warrantyReminderDays, next.warrantyReminderDays);
    }
    return current[field] !== next[field];
  });
}
