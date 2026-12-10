import { describe, expect, it } from 'vitest';
import { formatDateTime, readPage, readParam, toQuery } from './query';

describe('readParam', () => {
  it('trims and returns the first value', () => {
    expect(readParam({ a: '  x ' }, 'a')).toBe('x');
    expect(readParam({ a: ['first', 'second'] }, 'a')).toBe('first');
  });

  it('treats missing and blank values as absent', () => {
    expect(readParam({}, 'a')).toBeUndefined();
    expect(readParam({ a: '   ' }, 'a')).toBeUndefined();
    expect(readParam({ a: [] }, 'a')).toBeUndefined();
  });
});

describe('readPage', () => {
  it.each([
    [{}, 1],
    [{ page: '3' }, 3],
    [{ page: '0' }, 1],
    [{ page: '-2' }, 1],
    [{ page: '2.5' }, 1],
    [{ page: 'abc' }, 1],
    [{ page: '9999999' }, 1],
  ])('reads %j as page %i', (params, expected) => {
    expect(readPage(params)).toBe(expected);
  });
});

describe('toQuery', () => {
  it('skips undefined and empty values and encodes the rest', () => {
    expect(toQuery({ search: 'a&b', page: 2, roleCode: undefined, isActive: '' })).toBe(
      '?search=a%26b&page=2',
    );
  });

  it('returns an empty string when nothing is set', () => {
    expect(toQuery({ a: undefined })).toBe('');
  });
});

describe('formatDateTime', () => {
  it('says never for a missing instant', () => {
    expect(formatDateTime(null)).toBe('Never');
  });

  it('formats an instant', () => {
    expect(formatDateTime('2026-12-10T09:30:00.000Z')).toMatch(/2026/);
  });
});
