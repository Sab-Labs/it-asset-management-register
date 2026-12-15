export interface NavItem {
  readonly href: string;
  readonly label: string;
  /** Shown when the user holds any of these. Empty means every signed-in user. */
  readonly anyOf: readonly string[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Dashboard', anyOf: [] },
  { href: '/assets', label: 'Assets', anyOf: ['assets.read', 'assets.read.department'] },
  {
    href: '/assignments',
    label: 'Assignments',
    anyOf: ['assignments.read', 'assignments.read.department'],
  },
  {
    href: '/returns',
    label: 'Returns',
    anyOf: ['assignments.read', 'assignments.read.department'],
  },
  {
    href: '/transfers',
    label: 'Transfers',
    anyOf: ['transfers.read', 'transfers.read.department'],
  },
  { href: '/warranty', label: 'Warranty and AMC', anyOf: ['assets.read'] },
  {
    href: '/maintenance',
    label: 'Maintenance',
    anyOf: ['maintenance.read', 'maintenance.read.department', 'maintenance.work'],
  },
  {
    href: '/reports',
    label: 'Reports',
    anyOf: ['reports.read', 'reports.read.department', 'reports.maintenance'],
  },
  { href: '/my-assets', label: 'My assets', anyOf: ['assets.read.own'] },
  { href: '/notifications', label: 'Notifications', anyOf: ['notifications.read'] },
  { href: '/users', label: 'Users', anyOf: ['users.read'] },
  {
    href: '/employees',
    label: 'Employees',
    anyOf: ['employees.read', 'employees.read.department'],
  },
  { href: '/departments', label: 'Departments', anyOf: ['departments.read'] },
  { href: '/locations', label: 'Locations', anyOf: ['locations.read'] },
  { href: '/asset-categories', label: 'Asset categories', anyOf: ['categories.read'] },
  { href: '/settings', label: 'Settings', anyOf: ['admin.settings.manage'] },
  { href: '/audit-log', label: 'Audit log', anyOf: ['admin.audit.read'] },
  { href: '/profile', label: 'My profile', anyOf: [] },
];

export function hasAnyPermission(granted: readonly string[], anyOf: readonly string[]): boolean {
  return anyOf.length === 0 || anyOf.some((code) => granted.includes(code));
}

/** Hides links the user cannot use. The API still enforces every permission. */
export function visibleNavItems(granted: readonly string[]): readonly NavItem[] {
  return NAV_ITEMS.filter((item) => hasAnyPermission(granted, item.anyOf));
}

/** Only same-site relative paths are followed after sign-in, never another origin. */
export function safeReturnPath(value: string | undefined): string {
  if (
    value === undefined ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    return '/';
  }
  return value;
}
