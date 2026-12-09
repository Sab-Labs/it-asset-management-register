import { createParamDecorator, SetMetadata } from '@nestjs/common';
import type { CustomDecorator, ExecutionContext } from '@nestjs/common';
import { unauthenticated } from '../common/app-error';
import type { AppRequest, AuthContext } from '../common/app-request';
import type { PermissionCode } from './permission-definitions';

export const IS_PUBLIC_KEY = 'auth:isPublic';
export const ALLOW_PENDING_PASSWORD_CHANGE_KEY = 'auth:allowPendingPasswordChange';
export const REQUIRED_PERMISSIONS_KEY = 'auth:requiredPermissions';
export const STRICT_RATE_LIMIT_KEY = 'rateLimit:strict';

/** Opts an endpoint out of authentication. Everything else requires a valid session. */
export const Public = (): CustomDecorator => SetMetadata(IS_PUBLIC_KEY, true);

/** Lets a user who must still change their password reach this endpoint. */
export const AllowPendingPasswordChange = (): CustomDecorator =>
  SetMetadata(ALLOW_PENDING_PASSWORD_CHANGE_KEY, true);

/** The caller must hold every listed permission. */
export const RequirePermissions = (...permissions: PermissionCode[]): CustomDecorator =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

/** Applies the low per-minute limit used for endpoints that accept credentials. */
export const StrictRateLimit = (): CustomDecorator => SetMetadata(STRICT_RATE_LIMIT_KEY, true);

/** Injects the authenticated caller that the auth guard attached to the request. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext => {
    const request = context.switchToHttp().getRequest<AppRequest>();
    if (request.auth === undefined) {
      throw unauthenticated();
    }
    return request.auth;
  },
);
