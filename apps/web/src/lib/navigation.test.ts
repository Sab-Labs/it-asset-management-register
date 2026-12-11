import { describe, expect, it } from 'vitest';
import { hasAnyPermission, safeReturnPath, visibleNavItems } from './navigation';

const hrefs = (granted: readonly string[]): readonly string[] =>
  visibleNavItems(granted).map((item) => item.href);

describe('visibleNavItems', () => {
  it('shows only the dashboard and profile to a user with no permissions', () => {
    expect(hrefs([])).toEqual(['/', '/profile']);
  });

  it('shows reference data to an employee', () => {
    expect(hrefs(['departments.read', 'locations.read', 'categories.read'])).toEqual([
      '/',
      '/departments',
      '/locations',
      '/asset-categories',
      '/profile',
    ]);
  });

  it('shows employees to a department manager through the department-scoped permission', () => {
    expect(hrefs(['employees.read.department'])).toContain('/employees');
  });

  it('shows assets to holders of assets.read or assets.read.department only', () => {
    expect(hrefs(['assets.read'])).toContain('/assets');
    expect(hrefs(['assets.read.department'])).toContain('/assets');
    expect(hrefs(['assets.manage'])).not.toContain('/assets');
    expect(hrefs([])).not.toContain('/assets');
  });

  it('shows settings only to holders of admin.settings.manage', () => {
    expect(hrefs(['admin.settings.manage'])).toContain('/settings');
    expect(hrefs(['settings.read'])).not.toContain('/settings');
  });

  it('shows users only with users.read', () => {
    expect(hrefs(['users.read'])).toContain('/users');
    expect(hrefs(['admin.users.manage'])).not.toContain('/users');
  });
});

describe('hasAnyPermission', () => {
  it('is true for an empty requirement', () => {
    expect(hasAnyPermission([], [])).toBe(true);
  });

  it('needs at least one match', () => {
    expect(hasAnyPermission(['a'], ['b', 'c'])).toBe(false);
    expect(hasAnyPermission(['a', 'c'], ['b', 'c'])).toBe(true);
  });
});

describe('safeReturnPath', () => {
  it.each(['/', '/users', '/users/123?tab=roles'])('keeps the same-site path %s', (path) => {
    expect(safeReturnPath(path)).toBe(path);
  });

  it.each([
    undefined,
    '',
    'users',
    'https://evil.example/',
    '//evil.example',
    '/\\evil.example',
    '/users\\..\\x',
    'javascript:alert(1)',
  ])('falls back to the dashboard for %s', (path) => {
    expect(safeReturnPath(path)).toBe('/');
  });
});
