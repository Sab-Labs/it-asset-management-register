import type { CustomFieldDefinition } from '../asset-categories/custom-fields';
import { readCustomValues, validateCustomValues } from './custom-values';

/** Runs an action that must throw and returns what it threw. */
function thrown(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the action to throw');
}

const FIELDS: CustomFieldDefinition[] = [
  { key: 'ramGb', label: 'RAM (GB)', type: 'number', required: true },
  { key: 'os', label: 'Operating system', type: 'text', required: false },
  { key: 'leasedUntil', label: 'Leased until', type: 'date', required: false },
  { key: 'touchscreen', label: 'Touchscreen', type: 'boolean', required: false },
];

function refuses(values: unknown): void {
  expect(thrown(() => validateCustomValues(FIELDS, values))).toMatchObject({
    code: 'INVALID_CUSTOM_VALUES',
    status: 400,
  });
}

describe('validateCustomValues', () => {
  it('accepts a value of each type', () => {
    expect(
      validateCustomValues(FIELDS, {
        ramGb: 16,
        os: 'Linux',
        leasedUntil: '2028-02-29',
        touchscreen: false,
      }),
    ).toEqual({ ramGb: 16, os: 'Linux', leasedUntil: '2028-02-29', touchscreen: false });
  });

  it('drops optional fields that are absent or null', () => {
    expect(validateCustomValues(FIELDS, { ramGb: 8, os: null })).toEqual({ ramGb: 8 });
  });

  it('accepts no values when nothing is required', () => {
    expect(validateCustomValues([], {})).toEqual({});
  });

  it('refuses something that is not an object', () => {
    refuses(null);
    refuses([]);
    refuses('ramGb=8');
  });

  it('refuses an unknown key', () => {
    refuses({ ramGb: 8, colour: 'red' });
  });

  it('refuses a missing or null required value', () => {
    refuses({ os: 'Linux' });
    refuses({ ramGb: null });
  });

  it.each([
    ['text for a number', { ramGb: '16' }],
    ['an infinite number', { ramGb: Number.POSITIVE_INFINITY }],
    ['a number for text', { ramGb: 8, os: 5 }],
    ['text over 500 characters', { ramGb: 8, os: 'x'.repeat(501) }],
    ['an impossible date', { ramGb: 8, leasedUntil: '2027-02-29' }],
    ['a date with a time', { ramGb: 8, leasedUntil: '2027-01-01T00:00:00Z' }],
    ['text for a boolean', { ramGb: 8, touchscreen: 'yes' }],
  ])('refuses %s', (_label, values) => {
    refuses(values);
  });

  it('accepts text of exactly 500 characters', () => {
    expect(validateCustomValues(FIELDS, { ramGb: 1, os: 'x'.repeat(500) })).toEqual({
      ramGb: 1,
      os: 'x'.repeat(500),
    });
  });
});

describe('readCustomValues', () => {
  it('keeps text, finite numbers and yes/no values', () => {
    expect(readCustomValues({ a: 'x', b: 2, c: true })).toEqual({ a: 'x', b: 2, c: true });
  });

  it('leaves out anything else, and reads a non-object as no values', () => {
    expect(readCustomValues({ a: null, b: { nested: 1 }, c: [1], d: 'ok' })).toEqual({ d: 'ok' });
    expect(readCustomValues(null)).toEqual({});
    expect(readCustomValues([1, 2])).toEqual({});
    expect(readCustomValues('text')).toEqual({});
  });
});
