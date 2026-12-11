import { forbidden } from '../common/app-error';
import type { AuthContext } from '../common/app-request';

/** Which assets the caller may see. Built from the trusted session only, never from input. */
export type AssetScope =
  | { readonly kind: 'all' }
  | { readonly kind: 'department'; readonly departmentId: string }
  | { readonly kind: 'own'; readonly employeeId: string };

/** The employee holding an asset through an open assignment, if any. */
export interface AssetHolder {
  readonly employeeId: string;
  readonly departmentId: string | null;
}

/** Precedence all → department → own (plan B.2). An uncertain scope is refused. */
export function resolveAssetScope(auth: AuthContext): AssetScope {
  if (auth.permissions.has('assets.read')) {
    return { kind: 'all' };
  }
  if (auth.permissions.has('assets.read.department')) {
    // A Department Manager with no department has no known scope: refuse rather than guess.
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

/** A department also reaches the assets its employees hold, wherever they belong (ALC-6). */
export function isAssetVisible(
  scope: AssetScope,
  asset: { departmentId: string | null; holder: AssetHolder | null },
): boolean {
  switch (scope.kind) {
    case 'all':
      return true;
    case 'department':
      return (
        asset.departmentId === scope.departmentId ||
        asset.holder?.departmentId === scope.departmentId
      );
    case 'own':
      return asset.holder?.employeeId === scope.employeeId;
  }
}
