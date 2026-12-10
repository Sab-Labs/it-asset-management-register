import type { CookieOptions, Response } from 'express';
import type { AppConfig } from '../config/app-config';

export const ACCESS_COOKIE_NAME = 'itam_access';
export const REFRESH_COOKIE_NAME = 'itam_refresh';

/** The refresh token is only ever sent to the auth endpoints, not with every API call. */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export interface SessionTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
}

type CookieConfig = Pick<
  AppConfig,
  'isCookieSecure' | 'accessTokenTtlSeconds' | 'refreshTokenTtlSeconds'
>;

function buildBaseOptions(config: CookieConfig, path: string): CookieOptions {
  return {
    // Not readable by scripts, not sent on cross-site requests, HTTPS only unless disabled locally.
    httpOnly: true,
    sameSite: 'strict',
    secure: config.isCookieSecure,
    path,
  };
}

export function buildAccessCookieOptions(config: CookieConfig): CookieOptions {
  return { ...buildBaseOptions(config, '/'), maxAge: config.accessTokenTtlSeconds * 1000 };
}

export function buildRefreshCookieOptions(config: CookieConfig): CookieOptions {
  return {
    ...buildBaseOptions(config, REFRESH_COOKIE_PATH),
    maxAge: config.refreshTokenTtlSeconds * 1000,
  };
}

export function setSessionCookies(
  response: Response,
  tokens: SessionTokens,
  config: CookieConfig,
): void {
  response.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, buildAccessCookieOptions(config));
  response.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, buildRefreshCookieOptions(config));
}

export function clearSessionCookies(response: Response, config: CookieConfig): void {
  response.clearCookie(ACCESS_COOKIE_NAME, buildBaseOptions(config, '/'));
  response.clearCookie(REFRESH_COOKIE_NAME, buildBaseOptions(config, REFRESH_COOKIE_PATH));
}

/** Reads one cookie as text. cookie-parser's value is untyped, so it is narrowed here. */
export function readCookie(request: { cookies?: unknown }, name: string): string | undefined {
  const cookies: unknown = request.cookies;
  if (typeof cookies !== 'object' || cookies === null) {
    return undefined;
  }
  // Own properties only, so names such as "constructor" never resolve to inherited members.
  const value: unknown = Object.hasOwn(cookies, name) ? Reflect.get(cookies, name) : undefined;
  return typeof value === 'string' && value !== '' ? value : undefined;
}
