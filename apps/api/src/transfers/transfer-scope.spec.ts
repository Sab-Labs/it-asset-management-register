import { AppError } from '../common/app-error';
import type { AuthContext } from '../common/app-request';
import { isTransferVisible, resolveTransferScope } from './transfer-scope';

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

const TRANSFER = {
  fromEmployeeId: 'sender',
  toEmployeeId: 'receiver',
  fromDepartmentId: 'd-from',
  toDepartmentId: 'd-to',
};

describe('resolveTransferScope (TRF-U05)', () => {
  it('prefers all, then department, then own', () => {
    const every = ['transfers.read', 'transfers.read.department', 'assets.read.own'];
    expect(resolveTransferScope(auth(every, 'e1', 'd1'))).toEqual({ kind: 'all' });
    expect(resolveTransferScope(auth(every.slice(1), 'e1', 'd1'))).toEqual({
      kind: 'department',
      departmentId: 'd1',
    });
    expect(resolveTransferScope(auth(every.slice(2), 'e1', 'd1'))).toEqual({
      kind: 'own',
      employeeId: 'e1',
    });
  });

  it.each([
    ['a department reader with no department', ['transfers.read.department'], 'e1', undefined],
    ['an own reader with no employee record', ['assets.read.own'], undefined, 'd1'],
    ['a caller with no read permission', ['assignments.read'], 'e1', 'd1'],
  ])('refuses %s with 403', (_label, permissions, employeeId, departmentId) => {
    let caught: unknown;
    try {
      resolveTransferScope(auth(permissions, employeeId, departmentId));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).getStatus()).toBe(403);
  });
});

describe('isTransferVisible (TRF-U05)', () => {
  it('shows everything to the all scope', () => {
    expect(isTransferVisible({ kind: 'all' }, TRANSFER)).toBe(true);
  });

  it('shows a department both its outgoing and incoming transfers', () => {
    expect(isTransferVisible({ kind: 'department', departmentId: 'd-from' }, TRANSFER)).toBe(true);
    expect(isTransferVisible({ kind: 'department', departmentId: 'd-to' }, TRANSFER)).toBe(true);
    expect(isTransferVisible({ kind: 'department', departmentId: 'd-other' }, TRANSFER)).toBe(
      false,
    );
  });

  it('shows an employee transfers they send or receive', () => {
    expect(isTransferVisible({ kind: 'own', employeeId: 'sender' }, TRANSFER)).toBe(true);
    expect(isTransferVisible({ kind: 'own', employeeId: 'receiver' }, TRANSFER)).toBe(true);
    expect(isTransferVisible({ kind: 'own', employeeId: 'other' }, TRANSFER)).toBe(false);
  });

  it('never matches a missing employee or department', () => {
    const empty = {
      fromEmployeeId: null,
      toEmployeeId: null,
      fromDepartmentId: null,
      toDepartmentId: null,
    };
    expect(isTransferVisible({ kind: 'department', departmentId: 'd-from' }, empty)).toBe(false);
    expect(isTransferVisible({ kind: 'own', employeeId: 'sender' }, empty)).toBe(false);
  });
});
