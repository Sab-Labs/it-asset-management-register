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

function auth(permissions: string[], departmentId?: string): AuthContext {
  return {
    userId: 'user-1',
    email: 'caller@example.test',
    roleCodes: [],
    permissions: new Set(permissions),
    mustChangePassword: false,
    employeeId: undefined,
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

  it('refuses a caller with no asset permission', () => {
    expect(thrown(() => resolveAssetScope(auth(['employees.read'], 'd1')))).toMatchObject({
      status: 403,
    });
  });
});

describe('isAssetVisible', () => {
  it('shows everything to the all scope', () => {
    expect(isAssetVisible({ kind: 'all' }, { departmentId: null })).toBe(true);
    expect(isAssetVisible({ kind: 'all' }, { departmentId: 'd2' })).toBe(true);
  });

  it('shows a department scope only its own assets, never unassigned ones', () => {
    const scope = { kind: 'department', departmentId: 'd1' } as const;
    expect(isAssetVisible(scope, { departmentId: 'd1' })).toBe(true);
    expect(isAssetVisible(scope, { departmentId: 'd2' })).toBe(false);
    expect(isAssetVisible(scope, { departmentId: null })).toBe(false);
  });
});
