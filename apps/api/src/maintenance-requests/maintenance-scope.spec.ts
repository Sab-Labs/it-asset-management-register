import type { AuthContext } from '../common/app-request';
import { isMaintenanceVisible, resolveMaintenanceScope } from './maintenance-scope';

function auth(
  permissions: string[],
  extra: Partial<Pick<AuthContext, 'employeeId' | 'departmentId'>> = {},
): AuthContext {
  return {
    userId: 'user-1',
    email: 'caller@example.test',
    roleCodes: [],
    mustChangePassword: false,
    permissions: new Set(permissions),
    employeeId: extra.employeeId,
    departmentId: extra.departmentId,
  };
}

const ticket = {
  raisedById: 'someone',
  assignedToId: null,
  assetDepartmentId: 'dept-a',
  holderDepartmentId: null,
};

describe('resolveMaintenanceScope (MNR-U05)', () => {
  it('gives readers every request', () => {
    expect(resolveMaintenanceScope(auth(['maintenance.read']))).toEqual({ kind: 'all' });
  });

  it('gives a department reader their department, plus their own tickets', () => {
    expect(
      resolveMaintenanceScope(auth(['maintenance.read.department'], { departmentId: 'dept-a' })),
    ).toEqual({ kind: 'department', departmentId: 'dept-a', userId: 'user-1' });
  });

  it('refuses a department reader with no department rather than guess', () => {
    expect(() => resolveMaintenanceScope(auth(['maintenance.read.department']))).toThrow();
  });

  it('gives requesters and technicians their own tickets', () => {
    expect(resolveMaintenanceScope(auth(['maintenance.request']))).toEqual({
      kind: 'own',
      userId: 'user-1',
    });
    expect(resolveMaintenanceScope(auth(['maintenance.work']))).toEqual({
      kind: 'own',
      userId: 'user-1',
    });
  });

  it('refuses a caller without any maintenance permission', () => {
    expect(() => resolveMaintenanceScope(auth(['assets.read.own']))).toThrow();
  });
});

describe('isMaintenanceVisible (MNR-U05)', () => {
  it('shows everything to the all scope', () => {
    expect(isMaintenanceVisible({ kind: 'all' }, ticket)).toBe(true);
  });

  it('shows a department its assets, its holders and its own tickets', () => {
    const scope = { kind: 'department', departmentId: 'dept-a', userId: 'user-1' } as const;
    expect(isMaintenanceVisible(scope, ticket)).toBe(true);
    expect(
      isMaintenanceVisible(scope, {
        ...ticket,
        assetDepartmentId: 'dept-b',
        holderDepartmentId: 'dept-a',
      }),
    ).toBe(true);
    expect(isMaintenanceVisible(scope, { ...ticket, assetDepartmentId: 'dept-b' })).toBe(false);
    expect(
      isMaintenanceVisible(scope, { ...ticket, assetDepartmentId: null, raisedById: 'user-1' }),
    ).toBe(true);
  });

  it('shows the own scope what the caller raised or is assigned', () => {
    const scope = { kind: 'own', userId: 'user-1' } as const;
    expect(isMaintenanceVisible(scope, ticket)).toBe(false);
    expect(isMaintenanceVisible(scope, { ...ticket, raisedById: 'user-1' })).toBe(true);
    expect(isMaintenanceVisible(scope, { ...ticket, assignedToId: 'user-1' })).toBe(true);
  });
});
