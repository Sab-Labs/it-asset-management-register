import { Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { forbidden, unauthenticated } from '../common/app-error';
import type { AppRequest } from '../common/app-request';
import { ACCESS_COOKIE_NAME, readCookie } from './auth-cookies';
import { AuthUserRepository } from './auth-user.repository';
import { ALLOW_PENDING_PASSWORD_CHANGE_KEY, IS_PUBLIC_KEY } from './auth.decorators';
import { TokenService } from './token.service';

/**
 * Global and deny-by-default: every endpoint needs a valid session unless marked @Public().
 * The token only identifies the user. Whether they are still active, and what they may do,
 * is read from the database on each request, so a deactivation or role change takes effect
 * immediately instead of when the token expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly users: AuthUserRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, targets) === true) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AppRequest>();
    const claims = await this.tokens.verifyAccessToken(readCookie(request, ACCESS_COOKIE_NAME));
    if (claims === undefined) {
      throw unauthenticated();
    }
    const auth = await this.users.findAuthContext(claims.userId, claims.tokenVersion);
    if (auth === undefined) {
      throw unauthenticated();
    }

    const isAllowedWhilePending =
      this.reflector.getAllAndOverride<boolean | undefined>(
        ALLOW_PENDING_PASSWORD_CHANGE_KEY,
        targets,
      ) === true;
    if (auth.mustChangePassword && !isAllowedWhilePending) {
      throw forbidden(
        'PASSWORD_CHANGE_REQUIRED',
        'You must change your password before continuing',
      );
    }

    request.auth = auth;
    return true;
  }
}
