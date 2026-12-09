import type { PermissionCode } from '../auth/permission-definitions';

export const SUPER_ADMIN_ROLE_CODE = 'super_admin';

export interface RoleDefinition {
  readonly code: string;
  readonly name: string;
  readonly permissionCodes: readonly PermissionCode[];
}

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
      'departments.read',
    ],
  },
  {
    code: 'asset_manager',
    name: 'Asset Manager',
    permissionCodes: ['users.read', 'departments.read'],
  },
  {
    code: 'it_support',
    name: 'IT Support',
    permissionCodes: ['departments.read'],
  },
  {
    code: 'department_manager',
    name: 'Department Manager',
    permissionCodes: ['departments.read'],
  },
  {
    code: 'employee',
    name: 'Employee',
    permissionCodes: ['departments.read'],
  },
];
