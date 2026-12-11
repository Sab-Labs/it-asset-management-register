import type { AuthContext } from '../common/app-request';
import { isAssetVisible, resolveAssetScope } from './asset-scope';

/** Runs an action that must throw and returns what it threw. */
function thrown(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the action to throw');
}

function auth(permissions: string[], departmentId?: string, employeeId?: string): AuthContext {
  return {
    userId: 'user-1',
    email: 'caller@example.test',
    roleCodes: [],
    permissions: new Set(permissions),
    mustChangePassword: false,
    employeeId,
    departmentId,
  };
}

describe('resolveAssetScope', () => {
  it('gives every asset to holders of assets.read', () => {
    expect(resolveAssetScope(auth(['assets.read', 'assets.read.department'], 'd1'))).toEqual({
      kind: 'all',
    });
  });

  it('limits a department reader to their own department', () => {
    expect(resolveAssetScope(auth(['assets.read.department'], 'd1'))).toEqual({
      kind: 'department',
      departmentId: 'd1',
    });
  });

  it('refuses a department reader with no department, because the scope is unknown', () => {
    expect(thrown(() => resolveAssetScope(auth(['assets.read.department'])))).toMatchObject({
      status: 403,
    });
  });

  it('limits an own reader to the assets they hold (AST-3)', () => {
    expect(resolveAssetScope(auth(['assets.read.own'], 'd1', 'e1'))).toEqual({
      kind: 'own',
      employeeId: 'e1',
    });
  });

  it('prefers the department scope over own for a Department Manager', () => {
    expect(
      resolveAssetScope(auth(['assets.read.department', 'assets.read.own'], 'd1', 'e1')),
    ).toEqual({ kind: 'department', departmentId: 'd1' });
  });

  it('refuses an own reader with no employee record, because the scope is unknown', () => {
    expect(thrown(() => resolveAssetScope(auth(['assets.read.own'], 'd1')))).toMatchObject({
      status: 403,
    });
  });

  it('refuses a caller with no asset permission', () => {
    expect(thrown(() => resolveAssetScope(auth(['employees.read'], 'd1')))).toMatchObject({
      status: 403,
    });
  });
});

describe('isAssetVisible', () => {
  const holder = (employeeId: string, departmentId: string | null) => ({
    employeeId,
    departmentId,
  });

  it('shows everything to the all scope', () => {
    expect(isAssetVisible({ kind: 'all' }, { departmentId: null, holder: null })).toBe(true);
    expect(isAssetVisible({ kind: 'all' }, { departmentId: 'd2', holder: null })).toBe(true);
  });

  it('shows a department scope only its own assets, never unassigned ones', () => {
    const scope = { kind: 'department', departmentId: 'd1' } as const;
    expect(isAssetVisible(scope, { departmentId: 'd1', holder: null })).toBe(true);
    expect(isAssetVisible(scope, { departmentId: 'd2', holder: null })).toBe(false);
    expect(isAssetVisible(scope, { departmentId: null, holder: null })).toBe(false);
  });

  it('also shows a department scope the assets its employees hold (ALC-6)', () => {
    const scope = { kind: 'department', departmentId: 'd1' } as const;
    expect(isAssetVisible(scope, { departmentId: 'd2', holder: holder('e1', 'd1') })).toBe(true);
    expect(isAssetVisible(scope, { departmentId: null, holder: holder('e2', 'd2') })).toBe(false);
    expect(isAssetVisible(scope, { departmentId: null, holder: holder('e3', null) })).toBe(false);
  });

  it('shows an own scope only the assets the caller holds', () => {
    const scope = { kind: 'own', employeeId: 'e1' } as const;
    expect(isAssetVisible(scope, { departmentId: 'd1', holder: holder('e1', 'd1') })).toBe(true);
    expect(isAssetVisible(scope, { departmentId: 'd1', holder: holder('e2', 'd1') })).toBe(false);
    expect(isAssetVisible(scope, { departmentId: 'd1', holder: null })).toBe(false);
  });
});
