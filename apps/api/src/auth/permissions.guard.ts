import { Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { forbidden } from '../common/app-error';
import type { AppRequest } from '../common/app-request';
import { REQUIRED_PERMISSIONS_KEY } from './auth.decorators';

/**
 * Coarse access check: the caller must hold every permission the endpoint declares.
 * Object-level rules (whose record, which department, what state) live in the use cases.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<readonly string[] | undefined>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (required === undefined || required.length === 0) {
      return true;
    }
    const auth = context.switchToHttp().getRequest<AppRequest>().auth;
    if (auth === undefined || !required.every((permission) => auth.permissions.has(permission))) {
      throw forbidden();
    }
    return true;
  }
}
