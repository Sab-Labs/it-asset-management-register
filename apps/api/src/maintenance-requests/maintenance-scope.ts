import { forbidden } from '../common/app-error';
import type { AuthContext } from '../common/app-request';

/** Which maintenance requests the caller may see. Built from the trusted session only (T112). */
export type MaintenanceScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'department'; readonly departmentId: string; readonly userId: string }
  | { readonly kind: 'own'; readonly userId: string };

export interface MaintenanceVisibility {
  readonly raisedById: string;
  readonly assignedToId: string | null;
  readonly assetDepartmentId: string | null;
  readonly holderDepartmentId: string | null;
}

/** Precedence all → department → own. An uncertain scope is refused rather than guessed. */
export function resolveMaintenanceScope(auth: AuthContext): MaintenanceScope {
  if (auth.permissions.has('maintenance.read')) {
    return { kind: 'all' };
  }
  if (auth.permissions.has('maintenance.read.department')) {
    if (auth.departmentId === undefined) {
      throw forbidden();
    }
    return { kind: 'department', departmentId: auth.departmentId, userId: auth.userId };
  }
  if (auth.permissions.has('maintenance.request') || auth.permissions.has('maintenance.work')) {
    return { kind: 'own', userId: auth.userId };
  }
  throw forbidden();
}

function isOwn(userId: string, ticket: MaintenanceVisibility): boolean {
  return ticket.raisedById === userId || ticket.assignedToId === userId;
}

/** A department sees its assets and what its people hold (as ALC-6), plus its own tickets. */
export function isMaintenanceVisible(
  scope: MaintenanceScope,
  ticket: MaintenanceVisibility,
): boolean {
  switch (scope.kind) {
    case 'all':
      return true;
    case 'department':
      return (
        ticket.assetDepartmentId === scope.departmentId ||
        ticket.holderDepartmentId === scope.departmentId ||
        isOwn(scope.userId, ticket)
      );
    case 'own':
      return isOwn(scope.userId, ticket);
  }
}
