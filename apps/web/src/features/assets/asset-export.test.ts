import { describe, expect, it } from 'vitest';
import { exportHref } from './asset-export';

describe('exportHref', () => {
  it('points at the export endpoint through the same-origin API path', () => {
    expect(exportHref({})).toBe('/api/v1/assets/export');
  });

  it('carries the filters the list is showing, and drops empty ones', () => {
    expect(
      exportHref({
        search: 'dell laptop',
        status: 'available',
        categoryId: undefined,
        condition: '',
      }),
    ).toBe('/api/v1/assets/export?search=dell+laptop&status=available');
  });
});
