import { describe, expect, it } from 'vitest';
import { formatReminderDays, parseReminderDays } from './reminder-days';

describe('parseReminderDays', () => {
  it.each([
    ['90, 60, 30, 0', [90, 60, 30, 0]],
    ['30', [30]],
    [' 0 ,365 ', [0, 365]],
    ['1,2,3,4,5,6', [1, 2, 3, 4, 5, 6]],
  ])('reads %p as %p', (text, days) => {
    expect(parseReminderDays(text)).toEqual({ ok: true, days });
  });

  it.each([
    ['empty', ''],
    ['only commas', ' , '],
    ['text', '90, abc'],
    ['a fraction', '1.5'],
    ['a negative number', '-1'],
    ['over a year', '400'],
    ['seven values', '1,2,3,4,5,6,7'],
    ['a repeat', '30, 30'],
    ['an empty item', '90,,30'],
    ['a sign', '+30'],
  ])('refuses %s', (_label, text) => {
    const result = parseReminderDays(text);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe(
        'Enter 1 to 6 different whole numbers from 0 to 365, separated by commas.',
      );
    }
  });
});

describe('formatReminderDays', () => {
  it('joins the days for editing', () => {
    expect(formatReminderDays([90, 60, 30, 0])).toBe('90, 60, 30, 0');
  });
});
