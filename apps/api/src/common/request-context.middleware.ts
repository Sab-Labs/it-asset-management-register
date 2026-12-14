import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { AppRequest } from './app-request';

/** A request taking this long or longer is logged as a warning, for alerting (CC-07). */
export const SLOW_REQUEST_MS = 2_000;

/**
 * Gives every request a server-generated trace id and writes one structured log line
 * when it finishes. Logs an allow-list of fields: never headers, cookies, query or body.
 * Slow requests and connections closed before the reply are warnings, so monitoring can
 * alert on them without parsing durations.
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  private readonly logger = new Logger('Http');

  use(request: AppRequest, response: Response, next: NextFunction): void {
    const traceId = randomUUID();
    const startedAt = Date.now();
    request.traceId = traceId;
    response.setHeader('X-Request-Id', traceId);

    const fields = () => ({
      traceId,
      method: request.method,
      // Path without the query string, which may carry search terms.
      path: request.path,
    });

    response.on('finish', () => {
      const durationMs = Date.now() - startedAt;
      const line = {
        event: 'request.completed',
        ...fields(),
        status: response.statusCode,
        durationMs,
        actorId: request.auth?.userId,
      };
      if (durationMs >= SLOW_REQUEST_MS) {
        this.logger.warn({ ...line, slow: true });
      } else {
        this.logger.log(line);
      }
    });
    response.on('close', () => {
      if (response.writableFinished) return;
      this.logger.warn({
        event: 'request.aborted',
        ...fields(),
        durationMs: Date.now() - startedAt,
        actorId: request.auth?.userId,
      });
    });
    next();
  }
}
