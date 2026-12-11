import { forbidden } from '../common/app-error';
import type { AuthContext } from '../common/app-request';

/** Which assignments the caller may see. Built from the trusted session only (plan B.2). */
export type AssignmentScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'department'; readonly departmentId: string }
  | { readonly kind: 'own'; readonly employeeId: string };

/** Precedence all → department → own. An uncertain scope is refused rather than guessed. */
export function resolveAssignmentScope(auth: AuthContext): AssignmentScope {
  if (auth.permissions.has('assignments.read')) {
    return { kind: 'all' };
  }
  if (auth.permissions.has('assignments.read.department')) {
    if (auth.departmentId === undefined) {
      throw forbidden();
    }
    return { kind: 'department', departmentId: auth.departmentId };
  }
  if (auth.permissions.has('assets.read.own')) {
    if (auth.employeeId === undefined) {
      throw forbidden();
    }
    return { kind: 'own', employeeId: auth.employeeId };
  }
  throw forbidden();
}

export function isAssignmentVisible(
  scope: AssignmentScope,
  assignment: { employeeId: string; employeeDepartmentId: string | null },
): boolean {
  switch (scope.kind) {
    case 'all':
      return true;
    case 'department':
      return assignment.employeeDepartmentId === scope.departmentId;
    case 'own':
      return assignment.employeeId === scope.employeeId;
  }
}
