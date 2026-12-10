import { Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { forbidden } from '../common/app-error';
import type { AppRequest } from '../common/app-request';
import { REQUIRED_ANY_PERMISSION_KEY, REQUIRED_PERMISSIONS_KEY } from './auth.decorators';

/**
 * Coarse access check: the caller must hold every permission the endpoint declares with
 * @RequirePermissions(), and at least one of those it declares with @RequireAnyPermission().
 * Object-level rules (whose record, which department, what state) live in the use cases.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const required =
      this.reflector.getAllAndOverride<readonly string[] | undefined>(
        REQUIRED_PERMISSIONS_KEY,
        targets,
      ) ?? [];
    const anyOf =
      this.reflector.getAllAndOverride<readonly string[] | undefined>(
        REQUIRED_ANY_PERMISSION_KEY,
        targets,
      ) ?? [];
    if (required.length === 0 && anyOf.length === 0) {
      return true;
    }
    const auth = context.switchToHttp().getRequest<AppRequest>().auth;
    if (auth === undefined) {
      throw forbidden();
    }
    const hasAll = required.every((permission) => auth.permissions.has(permission));
    const hasAny =
      anyOf.length === 0 || anyOf.some((permission) => auth.permissions.has(permission));
    if (!hasAll || !hasAny) {
      throw forbidden();
    }
    return true;
  }
}
