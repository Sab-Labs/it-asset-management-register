import type { IconName } from '@/design-system';

/** Sidebar groups, in display order. `account` links sit beside sign-out, not in a group. */
export const NAV_GROUPS = ['Overview', 'Inventory', 'Operations', 'Administration'] as const;
export type NavGroup = (typeof NAV_GROUPS)[number] | 'account';

export interface NavItem {
  readonly href: string;
  readonly label: string;
  /** The sidebar icon, from the design system's set. */
  readonly icon: IconName;
  readonly group: NavGroup;
  /** Shown when the user holds any of these. Empty means every signed-in user. */
  readonly anyOf: readonly string[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Dashboard', icon: 'dashboard', group: 'Overview', anyOf: [] },
  {
    href: '/my-assets',
    label: 'My assets',
    icon: 'laptop',
    group: 'Overview',
    anyOf: ['assets.read.own'],
  },
  {
    href: '/notifications',
    label: 'Notifications',
    icon: 'bell',
    group: 'Overview',
    anyOf: ['notifications.read'],
  },
  {
    href: '/reports',
    label: 'Reports',
    icon: 'chart',
    group: 'Overview',
    anyOf: ['reports.read', 'reports.read.department', 'reports.maintenance'],
  },
  {
    href: '/assets',
    label: 'Assets',
    icon: 'box',
    group: 'Inventory',
    anyOf: ['assets.read', 'assets.read.department'],
  },
  {
    href: '/warranty',
    label: 'Warranty and AMC',
    icon: 'shield',
    group: 'Inventory',
    anyOf: ['assets.read'],
  },
  {
    href: '/assignments',
    label: 'Assignments',
    icon: 'handoff',
    group: 'Operations',
    anyOf: ['assignments.read', 'assignments.read.department'],
  },
  {
    href: '/returns',
    label: 'Returns',
    icon: 'undo',
    group: 'Operations',
    anyOf: ['assignments.read', 'assignments.read.department'],
  },
  {
    href: '/transfers',
    label: 'Transfers',
    icon: 'truck',
    group: 'Operations',
    anyOf: ['transfers.read', 'transfers.read.department'],
  },
  {
    href: '/maintenance',
    label: 'Maintenance',
    icon: 'wrench',
    group: 'Operations',
    anyOf: ['maintenance.read', 'maintenance.read.department', 'maintenance.work'],
  },
  { href: '/users', label: 'Users', icon: 'users', group: 'Administration', anyOf: ['users.read'] },
  {
    href: '/employees',
    label: 'Employees',
    icon: 'idCard',
    group: 'Administration',
    anyOf: ['employees.read', 'employees.read.department'],
  },
  {
    href: '/departments',
    label: 'Departments',
    icon: 'building',
    group: 'Administration',
    anyOf: ['departments.read'],
  },
  {
    href: '/locations',
    label: 'Locations',
    icon: 'pin',
    group: 'Administration',
    anyOf: ['locations.read'],
  },
  {
    href: '/asset-categories',
    label: 'Asset categories',
    icon: 'tag',
    group: 'Administration',
    anyOf: ['categories.read'],
  },
  {
    href: '/settings',
    label: 'Settings',
    icon: 'sliders',
    group: 'Administration',
    anyOf: ['admin.settings.manage'],
  },
  {
    href: '/audit-log',
    label: 'Audit log',
    icon: 'scroll',
    group: 'Administration',
    anyOf: ['admin.audit.read'],
  },
  { href: '/profile', label: 'My profile', icon: 'user', group: 'account', anyOf: [] },
];

export interface NavSection {
  readonly label: (typeof NAV_GROUPS)[number];
  readonly items: readonly NavItem[];
}

export function hasAnyPermission(granted: readonly string[], anyOf: readonly string[]): boolean {
  return anyOf.length === 0 || anyOf.some((code) => granted.includes(code));
}

/** Hides links the user cannot use. The API still enforces every permission. */
export function visibleNavItems(granted: readonly string[]): readonly NavItem[] {
  return NAV_ITEMS.filter((item) => hasAnyPermission(granted, item.anyOf));
}

/** The sidebar's groups with the links the user may use; a group with none is left out. */
export function navSections(granted: readonly string[]): readonly NavSection[] {
  const visible = visibleNavItems(granted);
  return NAV_GROUPS.map((label) => ({
    label,
    items: visible.filter((item) => item.group === label),
  })).filter((section) => section.items.length > 0);
}

/** Links shown beside the account's name and sign-out, such as the profile. */
export function accountNavItems(granted: readonly string[]): readonly NavItem[] {
  return visibleNavItems(granted).filter((item) => item.group === 'account');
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
