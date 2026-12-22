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
  'admin.audit.read',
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

describe('asset access (plan B.1)', () => {
  const holders = (permission: string): string[] =>
    ROLE_DEFINITIONS.filter((role) => role.permissionCodes.some((code) => code === permission))
      .map((role) => role.code)
      .sort();

  it('lets Super Admin, Asset Manager and IT Support read every asset', () => {
    expect(holders('assets.read')).toEqual(['asset_manager', 'it_support', 'super_admin']);
  });

  it('gives a Department Manager only their own department', () => {
    expect(holders('assets.read.department')).toEqual(['department_manager', 'super_admin']);
  });

  it('lets only Super Admin and Asset Manager register and edit assets', () => {
    expect(holders('assets.manage')).toEqual(['asset_manager', 'super_admin']);
  });

  it('lets only Super Admin and Asset Manager export the register (T72)', () => {
    expect(holders('assets.export')).toEqual(['asset_manager', 'super_admin']);
    // M11, T121, T122: depreciation figures and settings stay with asset managers.
    expect(holders('depreciation.read')).toEqual(['asset_manager', 'super_admin']);
    expect(holders('depreciation.manage')).toEqual(['asset_manager', 'super_admin']);
  });

  it('gives the Employee role only the assets they hold (AST-3)', () => {
    const employee = ROLE_DEFINITIONS.find((role) => role.code === 'employee');
    expect(employee?.permissionCodes.filter((code) => code.startsWith('assets.'))).toEqual([
      'assets.read.own',
    ]);
  });

  it('lets every role see the assets it holds, because anyone can hold one (plan B.1)', () => {
    expect(holders('assets.read.own')).toEqual([
      'asset_manager',
      'department_manager',
      'employee',
      'it_support',
      'super_admin',
    ]);
  });
});

describe('assignment access (plan B.1)', () => {
  const holders = (permission: string): string[] =>
    ROLE_DEFINITIONS.filter((role) => role.permissionCodes.some((code) => code === permission))
      .map((role) => role.code)
      .sort();

  it('lets Super Admin, Asset Manager and IT Support read every assignment', () => {
    expect(holders('assignments.read')).toEqual(['asset_manager', 'it_support', 'super_admin']);
  });

  it("gives a Department Manager their department's assignments", () => {
    expect(holders('assignments.read.department')).toEqual(['department_manager', 'super_admin']);
  });

  it('lets only Super Admin and Asset Manager allocate and cancel', () => {
    expect(holders('assignments.manage')).toEqual(['asset_manager', 'super_admin']);
  });

  it('lets Department Managers approve; the Super Admin holds it only as the full catalogue', () => {
    expect(holders('assignments.approve')).toEqual(['department_manager', 'super_admin']);
  });

  it('lets every role acknowledge an allocation made to them', () => {
    expect(holders('assignments.acknowledge')).toHaveLength(5);
  });

  it('lets only Super Admin and Asset Manager process and inspect returns (RET-5)', () => {
    expect(holders('returns.manage')).toEqual(['asset_manager', 'super_admin']);
  });

  it('lets every role acknowledge a return of their own (RET-5)', () => {
    expect(holders('returns.acknowledge')).toHaveLength(5);
  });

  it('lets only Super Admin and Asset Manager request and cancel transfers (TRF-U07)', () => {
    expect(holders('transfers.manage')).toEqual(['asset_manager', 'super_admin']);
  });

  it('gives transfer reading and approval the same reach as assignments (TRF-U07)', () => {
    expect(holders('transfers.read')).toEqual(['asset_manager', 'it_support', 'super_admin']);
    expect(holders('transfers.read.department')).toEqual(['department_manager', 'super_admin']);
    expect(holders('transfers.approve')).toEqual(['department_manager', 'super_admin']);
  });

  it('lets only Super Admin and Asset Manager manage warranty and AMC contracts (WAR-S06)', () => {
    expect(holders('warranty.manage')).toEqual(['asset_manager', 'super_admin']);
  });

  it('lets IT Support read software licences, and only managers change them (LIC-1)', () => {
    expect(holders('licenses.read')).toEqual(['asset_manager', 'it_support', 'super_admin']);
    expect(holders('licenses.manage')).toEqual(['asset_manager', 'super_admin']);
  });

  it('grants the maintenance permissions as decided in MNT-5', () => {
    expect(holders('maintenance.request')).toHaveLength(5);
    expect(holders('maintenance.read')).toEqual(['asset_manager', 'it_support', 'super_admin']);
    expect(holders('maintenance.read.department')).toEqual(['department_manager', 'super_admin']);
    expect(holders('maintenance.manage')).toEqual(['asset_manager', 'super_admin']);
    expect(holders('maintenance.work')).toEqual(['it_support', 'super_admin']);
  });

  it('grants notifications.read to every role, for their own notifications only (NOT-4)', () => {
    expect(holders('notifications.read')).toHaveLength(5);
  });

  it('grants assets.retire to the Super Admin and Asset Manager only (RTR-S01)', () => {
    expect(holders('assets.retire')).toEqual(['asset_manager', 'super_admin']);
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
