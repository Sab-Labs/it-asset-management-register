import { describe, expect, it } from 'vitest';
import {
  NAV_ITEMS,
  accountNavItems,
  hasAnyPermission,
  navSections,
  safeReturnPath,
  visibleNavItems,
} from './navigation';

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

  it('shows assignments to holders of assignments.read or its department form only', () => {
    expect(hrefs(['assignments.read'])).toContain('/assignments');
    expect(hrefs(['assignments.read.department'])).toContain('/assignments');
    expect(hrefs(['assignments.acknowledge'])).not.toContain('/assignments');
  });

  it('shows maintenance to queue readers and technicians only (MNR-F07)', () => {
    expect(hrefs(['maintenance.read'])).toContain('/maintenance');
    expect(hrefs(['maintenance.read.department'])).toContain('/maintenance');
    expect(hrefs(['maintenance.work'])).toContain('/maintenance');
    expect(hrefs(['maintenance.request'])).not.toContain('/maintenance');
    expect(hrefs(['maintenance.manage'])).not.toContain('/maintenance');
  });

  it('shows warranty and AMC to holders of assets.read only (WAR-F06)', () => {
    expect(hrefs(['assets.read'])).toContain('/warranty');
    expect(hrefs(['assets.read.department'])).not.toContain('/warranty');
    expect(hrefs(['warranty.manage'])).not.toContain('/warranty');
    expect(hrefs(['assets.read.own'])).not.toContain('/warranty');
  });

  it('shows the audit log to holders of admin.audit.read only (AUD-F04)', () => {
    expect(hrefs(['admin.audit.read'])).toContain('/audit-log');
    expect(hrefs(['admin.settings.manage'])).not.toContain('/audit-log');
    expect(hrefs(['reports.read'])).not.toContain('/audit-log');
  });

  it('shows transfers to their readers only (TRF-F05)', () => {
    expect(hrefs(['transfers.read'])).toContain('/transfers');
    expect(hrefs(['transfers.read.department'])).toContain('/transfers');
    expect(hrefs(['transfers.manage'])).not.toContain('/transfers');
    expect(hrefs(['assets.read.own'])).not.toContain('/transfers');
  });

  it('shows returns to the same readers as assignments (RET-F05)', () => {
    expect(hrefs(['assignments.read'])).toContain('/returns');
    expect(hrefs(['assignments.read.department'])).toContain('/returns');
    expect(hrefs(['returns.manage'])).not.toContain('/returns');
    expect(hrefs(['assets.read.own', 'returns.acknowledge'])).not.toContain('/returns');
  });

  it('shows My assets to holders of assets.read.own only', () => {
    expect(hrefs(['assets.read.own'])).toContain('/my-assets');
    expect(hrefs(['assets.read.own'])).not.toContain('/assets');
    expect(hrefs([])).not.toContain('/my-assets');
  });

  it('shows notifications to holders of notifications.read only (NOT-F01)', () => {
    expect(hrefs(['notifications.read'])).toContain('/notifications');
    expect(hrefs([])).not.toContain('/notifications');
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

describe('navSections', () => {
  const sections = (granted: readonly string[]) =>
    navSections(granted).map((section) => [section.label, section.items.map((item) => item.href)]);

  it('groups the links in a fixed order and leaves out empty groups', () => {
    expect(sections([])).toEqual([['Overview', ['/']]]);
    expect(
      sections(['assets.read', 'assignments.read', 'admin.settings.manage', 'reports.read']),
    ).toEqual([
      ['Overview', ['/', '/reports']],
      ['Inventory', ['/assets', '/warranty']],
      ['Operations', ['/assignments', '/returns']],
      ['Administration', ['/settings']],
    ]);
  });

  it('gives an employee only their own views and reference data', () => {
    expect(
      sections([
        'assets.read.own',
        'notifications.read',
        'departments.read',
        'locations.read',
        'categories.read',
      ]),
    ).toEqual([
      ['Overview', ['/', '/my-assets', '/notifications']],
      ['Administration', ['/departments', '/locations', '/asset-categories']],
    ]);
  });

  it('gives a technician maintenance under Operations and no Inventory group', () => {
    const technician = sections(['maintenance.work', 'reports.maintenance']);
    expect(technician).toEqual([
      ['Overview', ['/', '/reports']],
      ['Operations', ['/maintenance']],
    ]);
  });

  it('puts every link in exactly one place, with the profile kept for the account area', () => {
    const everything = NAV_ITEMS.flatMap((item) => item.anyOf);
    const grouped = navSections(everything).flatMap((section) => section.items);
    const account = accountNavItems(everything);
    expect(account.map((item) => item.href)).toEqual(['/profile']);
    expect(grouped.length + account.length).toBe(NAV_ITEMS.length);
    expect(new Set(grouped.map((item) => item.href)).size).toBe(grouped.length);
  });
});
