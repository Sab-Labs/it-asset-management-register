import { forbidden } from '../common/app-error';
import type { AuthContext } from '../common/app-request';

/** Which transfers the caller may see. Built from the trusted session only (T93). */
export type TransferScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'department'; readonly departmentId: string }
  | { readonly kind: 'own'; readonly employeeId: string };

export interface TransferParties {
  readonly fromEmployeeId: string | null;
  readonly toEmployeeId: string | null;
  readonly fromDepartmentId: string | null;
  readonly toDepartmentId: string | null;
}

/** Precedence all → department → own. An uncertain scope is refused rather than guessed. */
export function resolveTransferScope(auth: AuthContext): TransferScope {
  if (auth.permissions.has('transfers.read')) {
    return { kind: 'all' };
  }
  if (auth.permissions.has('transfers.read.department')) {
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

/** A department sees what leaves and what arrives; an employee what they send or receive. */
export function isTransferVisible(scope: TransferScope, transfer: TransferParties): boolean {
  switch (scope.kind) {
    case 'all':
      return true;
    case 'department':
      return (
        transfer.fromDepartmentId === scope.departmentId ||
        transfer.toDepartmentId === scope.departmentId
      );
    case 'own':
      return (
        transfer.fromEmployeeId === scope.employeeId || transfer.toEmployeeId === scope.employeeId
      );
  }
}
