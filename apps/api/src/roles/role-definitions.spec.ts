import { PERMISSION_DEFINITIONS } from '../auth/permission-definitions';
import { ROLE_DEFINITIONS, SUPER_ADMIN_ROLE_CODE } from './role-definitions';

const ADMIN_ONLY_PERMISSIONS = [
  'admin.users.manage',
  'admin.roles.assign',
  'roles.read',
  'admin.departments.manage',
  'admin.locations.manage',
  'admin.categories.manage',
  'admin.employees.manage',
  'admin.settings.manage',
];

describe('scoped employee access', () => {
  it('gives a department manager only their own department, and employees nothing', () => {
    const grants = (code: string): readonly string[] =>
      ROLE_DEFINITIONS.find((role) => role.code === code)?.permissionCodes ?? [];

    expect(grants('department_manager')).toContain('employees.read.department');
    expect(grants('department_manager')).not.toContain('employees.read');
    expect(grants('employee')).not.toContain('employees.read');
    expect(grants('employee')).not.toContain('employees.read.department');
  });
});

describe('ROLE_DEFINITIONS', () => {
  it('defines exactly the five roles from the requirements, with unique codes', () => {
    const codes = ROLE_DEFINITIONS.map((role) => role.code);

    expect([...codes].sort()).toEqual([
      'asset_manager',
      'department_manager',
      'employee',
      'it_support',
      'super_admin',
    ]);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('gives the Super Admin every permission in the catalogue', () => {
    const superAdmin = ROLE_DEFINITIONS.find((role) => role.code === SUPER_ADMIN_ROLE_CODE);

    expect([...(superAdmin?.permissionCodes ?? [])].sort()).toEqual(
      PERMISSION_DEFINITIONS.map((permission) => permission.code).sort(),
    );
  });

  it('grants administrative permissions to no role other than Super Admin', () => {
    const otherRoles = ROLE_DEFINITIONS.filter((role) => role.code !== SUPER_ADMIN_ROLE_CODE);

    for (const role of otherRoles) {
      for (const permission of ADMIN_ONLY_PERMISSIONS) {
        expect(role.permissionCodes).not.toContain(permission);
      }
    }
  });

  it('lets only Super Admin and Asset Manager read the user list', () => {
    const readers = ROLE_DEFINITIONS.filter((role) => role.permissionCodes.includes('users.read'));

    expect(readers.map((role) => role.code).sort()).toEqual(['asset_manager', 'super_admin']);
  });

  it('lets every role read the organization settings', () => {
    for (const role of ROLE_DEFINITIONS) {
      expect(role.permissionCodes).toContain('settings.read');
    }
  });

  it('lets only the Super Admin change the organization settings', () => {
    const managers = ROLE_DEFINITIONS.filter((role) =>
      role.permissionCodes.includes('admin.settings.manage'),
    );

    expect(managers.map((role) => role.code)).toEqual([SUPER_ADMIN_ROLE_CODE]);
  });

  it('never lists the same permission twice for a role', () => {
    for (const role of ROLE_DEFINITIONS) {
      expect(new Set(role.permissionCodes).size).toBe(role.permissionCodes.length);
    }
  });
});

describe('PERMISSION_DEFINITIONS', () => {
  it('has unique codes and a description for each', () => {
    const codes = PERMISSION_DEFINITIONS.map((permission) => permission.code);

    expect(new Set(codes).size).toBe(codes.length);
    for (const permission of PERMISSION_DEFINITIONS) {
      expect(permission.description.length).toBeGreaterThan(0);
    }
  });
});
