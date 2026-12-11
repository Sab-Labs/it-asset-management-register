import { AppError } from '../common/app-error';
import {
  changedFields,
  isKnownCurrency,
  isKnownTimeZone,
  normalizeReminderDays,
} from './settings-rules';
import type { SettingsValues } from './settings-rules';

const CURRENT: SettingsValues = {
  name: 'My Organization',
  currency: 'USD',
  timeZone: 'UTC',
  assetTagPrefix: 'AST',
  allocationApprovalEnabled: false,
  warrantyReminderDays: [90, 60, 30, 0],
};

describe('isKnownCurrency', () => {
  it.each(['USD', 'INR', 'EUR'])('accepts the ISO 4217 code %s', (code) => {
    expect(isKnownCurrency(code)).toBe(true);
  });

  it.each(['usd', 'XYZ', '', 'US', 'USDX', 'U$D'])('refuses %p', (code) => {
    expect(isKnownCurrency(code)).toBe(false);
  });
});

describe('isKnownTimeZone', () => {
  it.each(['UTC', 'Asia/Kolkata', 'Asia/Calcutta', 'America/New_York', 'Etc/GMT+5'])(
    'accepts the IANA zone %s',
    (zone) => {
      expect(isKnownTimeZone(zone)).toBe(true);
    },
  );

  it.each(['Mars/Base', '../etc', '', 'utc', 'asia/kolkata', 'EST', 'GMT', '+05:30', 'Asia/'])(
    'refuses %p',
    (zone) => {
      expect(isKnownTimeZone(zone)).toBe(false);
    },
  );

  it('refuses a name longer than the column allows', () => {
    expect(isKnownTimeZone(`America/${'A'.repeat(60)}`)).toBe(false);
  });
});

describe('normalizeReminderDays', () => {
  it('sorts the days from furthest to nearest', () => {
    expect(normalizeReminderDays([30, 90, 0, 60])).toEqual([90, 60, 30, 0]);
  });

  it('keeps a single day', () => {
    expect(normalizeReminderDays([0])).toEqual([0]);
  });

  it('does not change the array it was given', () => {
    const days = [30, 90];
    normalizeReminderDays(days);
    expect(days).toEqual([30, 90]);
  });

  it('refuses a repeated day with INVALID_REMINDER_DAYS', () => {
    expect(() => normalizeReminderDays([30, 30])).toThrow(AppError);
    try {
      normalizeReminderDays([90, 30, 30]);
    } catch (error) {
      expect(error).toMatchObject({ code: 'INVALID_REMINDER_DAYS', status: 400 });
    }
  });
});

describe('changedFields', () => {
  it('lists exactly the fields that differ, in a stable order', () => {
    expect(
      changedFields(CURRENT, { ...CURRENT, timeZone: 'Asia/Kolkata', assetTagPrefix: 'IT' }),
    ).toEqual(['timeZone', 'assetTagPrefix']);
  });

  it('reports nothing for identical values', () => {
    expect(changedFields(CURRENT, { ...CURRENT })).toEqual([]);
  });

  it('treats re-ordered reminder days as unchanged', () => {
    expect(changedFields(CURRENT, { ...CURRENT, warrantyReminderDays: [0, 30, 60, 90] })).toEqual(
      [],
    );
  });

  it('notices a different set of reminder days and a toggled approval rule', () => {
    expect(
      changedFields(CURRENT, {
        ...CURRENT,
        allocationApprovalEnabled: true,
        warrantyReminderDays: [90, 30],
      }),
    ).toEqual(['allocationApprovalEnabled', 'warrantyReminderDays']);
  });

  it('notices every field', () => {
    expect(
      changedFields(CURRENT, {
        name: 'Synthetic Co',
        currency: 'INR',
        timeZone: 'Asia/Kolkata',
        assetTagPrefix: 'SC',
        allocationApprovalEnabled: true,
        warrantyReminderDays: [45],
      }),
    ).toEqual([
      'name',
      'currency',
      'timeZone',
      'assetTagPrefix',
      'allocationApprovalEnabled',
      'warrantyReminderDays',
    ]);
  });
});
