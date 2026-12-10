import { findDuplicateKey, readCustomFieldDefinitions } from './custom-fields';

const VALID = { key: 'ramGb', label: 'RAM (GB)', type: 'number', required: true };

describe('readCustomFieldDefinitions', () => {
  it('keeps well-formed definitions with only the known fields', () => {
    expect(readCustomFieldDefinitions([{ ...VALID, extra: 'dropped' }])).toEqual([VALID]);
  });

  it.each([
    ['not an array', { key: 'x' }],
    ['null', null],
    ['a string', '[]'],
  ])('returns nothing for %s', (_label, value) => {
    expect(readCustomFieldDefinitions(value)).toEqual([]);
  });

  it.each([
    ['a null entry', null],
    ['a number entry', 7],
    ['a key with spaces', { ...VALID, key: 'ram gb' }],
    ['a key starting with a digit', { ...VALID, key: '1ram' }],
    ['a non-string key', { ...VALID, key: 3 }],
    ['an empty label', { ...VALID, label: '' }],
    ['an over-long label', { ...VALID, label: 'x'.repeat(61) }],
    ['a non-string label', { ...VALID, label: 5 }],
    ['an unknown type', { ...VALID, type: 'script' }],
    ['a non-boolean required flag', { ...VALID, required: 'yes' }],
  ])('drops %s', (_label, entry) => {
    expect(readCustomFieldDefinitions([entry, VALID])).toEqual([VALID]);
  });

  it('keeps at most 20 definitions', () => {
    const many = Array.from({ length: 25 }, (_, index) => ({
      ...VALID,
      key: `field${String(index)}`,
    }));

    expect(readCustomFieldDefinitions(many)).toHaveLength(20);
  });
});

describe('findDuplicateKey', () => {
  it('finds a repeated key regardless of case', () => {
    expect(findDuplicateKey([{ key: 'ramGb' }, { key: 'cpu' }, { key: 'RAMGB' }])).toBe('RAMGB');
  });

  it('returns undefined when every key is different', () => {
    expect(findDuplicateKey([{ key: 'ramGb' }, { key: 'cpu' }])).toBeUndefined();
    expect(findDuplicateKey([])).toBeUndefined();
  });
});
