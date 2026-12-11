import type { AuthContext } from '../common/app-request';
import { isAssignmentVisible, resolveAssignmentScope } from './assignment-scope';

function thrown(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the action to throw');
}

function auth(permissions: string[], employeeId?: string, departmentId?: string): AuthContext {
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

describe('resolveAssignmentScope', () => {
  it('prefers all, then department, then own', () => {
    const every = ['assignments.read', 'assignments.read.department', 'assets.read.own'];
    expect(resolveAssignmentScope(auth(every, 'e1', 'd1'))).toEqual({ kind: 'all' });
    expect(resolveAssignmentScope(auth(every.slice(1), 'e1', 'd1'))).toEqual({
      kind: 'department',
      departmentId: 'd1',
    });
    expect(resolveAssignmentScope(auth(every.slice(2), 'e1', 'd1'))).toEqual({
      kind: 'own',
      employeeId: 'e1',
    });
  });

  it.each([
    ['a department reader with no department', ['assignments.read.department'], 'e1', undefined],
    ['an own reader with no employee record', ['assets.read.own'], undefined, 'd1'],
    ['a caller with no assignment permission', ['assets.read'], 'e1', 'd1'],
  ])('refuses %s', (_label, permissions, employeeId, departmentId) => {
    expect(
      thrown(() => resolveAssignmentScope(auth(permissions, employeeId, departmentId))),
    ).toMatchObject({
      status: 403,
    });
  });
});

describe('isAssignmentVisible', () => {
  const mine = { employeeId: 'e1', employeeDepartmentId: 'd1' };
  const theirs = { employeeId: 'e2', employeeDepartmentId: 'd2' };
  const unplaced = { employeeId: 'e3', employeeDepartmentId: null };

  it('shows everything to the all scope', () => {
    expect([mine, theirs, unplaced].every((a) => isAssignmentVisible({ kind: 'all' }, a))).toBe(
      true,
    );
  });

  it("shows a department only its employees' assignments", () => {
    const scope = { kind: 'department', departmentId: 'd1' } as const;
    expect([mine, theirs, unplaced].map((a) => isAssignmentVisible(scope, a))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('shows an own scope only its own assignments', () => {
    const scope = { kind: 'own', employeeId: 'e1' } as const;
    expect([mine, theirs, unplaced].map((a) => isAssignmentVisible(scope, a))).toEqual([
      true,
      false,
      false,
    ]);
  });
});
