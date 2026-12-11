import { forbidden } from '../common/app-error';
import type { AuthContext } from '../common/app-request';

/** Which assets the caller may see. Built from the trusted session only, never from input. */
export type AssetScope =
  { readonly kind: 'all' } | { readonly kind: 'department'; readonly departmentId: string };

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
  throw forbidden();
}

export function isAssetVisible(scope: AssetScope, asset: { departmentId: string | null }): boolean {
  return scope.kind === 'all' || asset.departmentId === scope.departmentId;
}
