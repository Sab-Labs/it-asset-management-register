import type { PermissionCode } from '../auth/permission-definitions';

export const SUPER_ADMIN_ROLE_CODE = 'super_admin';

export interface RoleDefinition {
  readonly code: string;
  readonly name: string;
  readonly permissionCodes: readonly PermissionCode[];
}

/**
 * Reference data every signed-in user needs, for example to fill a form's dropdowns or show
 * money in the organization's currency.
 */
const MASTER_DATA_READ: readonly PermissionCode[] = [
  'departments.read',
  'locations.read',
  'categories.read',
  'settings.read',
];

/**
 * The five system roles and the permissions each one grants for Module 1.
 * Later modules extend the lists; a role gets nothing it is not given here (deny by default).
 */
export const ROLE_DEFINITIONS: readonly RoleDefinition[] = [
  {
    code: SUPER_ADMIN_ROLE_CODE,
    name: 'Super Admin',
    permissionCodes: [
      'admin.users.manage',
      'admin.roles.assign',
      'users.read',
      'roles.read',
      ...MASTER_DATA_READ,
      'employees.read',
      'employees.read.department',
      'admin.departments.manage',
      'admin.locations.manage',
      'admin.categories.manage',
      'admin.employees.manage',
      'admin.settings.manage',
      'admin.audit.read',
      'assets.read',
      'assets.read.department',
      'assets.manage',
      'assets.export',
      'assets.retire',
      'depreciation.read',
      'depreciation.manage',
      'assets.read.own',
      'assignments.read',
      'assignments.read.department',
      'assignments.manage',
      'assignments.approve',
      'assignments.acknowledge',
      'returns.manage',
      'returns.acknowledge',
      'transfers.read',
      'transfers.read.department',
      'transfers.manage',
      'transfers.approve',
      'warranty.manage',
      'licenses.read',
      'licenses.manage',
      'maintenance.request',
      'maintenance.read',
      'maintenance.read.department',
      'maintenance.manage',
      'maintenance.work',
      'notifications.read',
      'reports.read',
      'reports.read.department',
      'reports.maintenance',
    ],
  },
  {
    code: 'asset_manager',
    name: 'Asset Manager',
    permissionCodes: [
      'users.read',
      ...MASTER_DATA_READ,
      'employees.read',
      'assets.read',
      'assets.manage',
      'assets.export',
      'assets.retire',
      'depreciation.read',
      'depreciation.manage',
      'assets.read.own',
      'assignments.read',
      'assignments.manage',
      'assignments.acknowledge',
      'returns.manage',
      'returns.acknowledge',
      'transfers.read',
      'transfers.manage',
      'warranty.manage',
      'licenses.read',
      'licenses.manage',
      'maintenance.request',
      'maintenance.read',
      'maintenance.manage',
      'notifications.read',
      'reports.read',
    ],
  },
  {
    code: 'it_support',
    name: 'IT Support',
    permissionCodes: [
      ...MASTER_DATA_READ,
      'employees.read',
      'assets.read',
      'assets.read.own',
      'assignments.read',
      'assignments.acknowledge',
      'returns.acknowledge',
      'transfers.read',
      'licenses.read',
      'maintenance.request',
      'maintenance.read',
      'maintenance.work',
      'notifications.read',
      'reports.maintenance',
    ],
  },
  {
    code: 'department_manager',
    name: 'Department Manager',
    permissionCodes: [
      ...MASTER_DATA_READ,
      'employees.read.department',
      'assets.read.department',
      'assets.read.own',
      'assignments.read.department',
      'assignments.approve',
      'assignments.acknowledge',
      'returns.acknowledge',
      'transfers.read.department',
      'transfers.approve',
      'maintenance.request',
      'maintenance.read.department',
      'notifications.read',
      'reports.read.department',
    ],
  },
  {
    code: 'employee',
    name: 'Employee',
    // Anyone can hold an asset, so every role sees and acknowledges what it holds (plan B.1).
    permissionCodes: [
      ...MASTER_DATA_READ,
      'assets.read.own',
      'assignments.acknowledge',
      'returns.acknowledge',
      'maintenance.request',
      'notifications.read',
    ],
  },
];
