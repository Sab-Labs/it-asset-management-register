import { Inject, Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { APP_CONFIG } from '../config/app-config';
import type { AppConfig } from '../config/app-config';
import { forbidden } from './app-error';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** True when a state-changing request claims to come from somewhere other than the web app. */
export function isCrossOriginWrite(
  method: string,
  originHeader: string | undefined,
  fetchSiteHeader: string | undefined,
  webOrigin: string,
): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) {
    return false;
  }
  if (originHeader !== undefined && originHeader !== webOrigin) {
    return true;
  }
  return fetchSiteHeader === 'cross-site';
}

/**
 * Second line of defence against cross-site request forgery, behind SameSite=Strict cookies.
 * Browsers attach Origin to cross-origin writes; a mismatch is refused before any handler runs.
 */
@Injectable()
export class OriginCheckMiddleware implements NestMiddleware {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  use(request: Request, _response: Response, next: NextFunction): void {
    const fetchSite = request.headers['sec-fetch-site'];
    const isRefused = isCrossOriginWrite(
      request.method,
      request.headers.origin,
      typeof fetchSite === 'string' ? fetchSite : undefined,
      this.config.webOrigin,
    );
    if (isRefused) {
      // Thrown, not passed to next(): Nest routes a thrown error through the exception filter.
      throw forbidden('ORIGIN_NOT_ALLOWED', 'This request origin is not allowed');
    }
    next();
  }
}
