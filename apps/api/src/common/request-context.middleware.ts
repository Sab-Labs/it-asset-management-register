import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { AppRequest } from './app-request';

/**
 * Gives every request a server-generated trace id and writes one structured log line
 * when it finishes. Logs an allow-list of fields: never headers, cookies, query or body.
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  private readonly logger = new Logger('Http');

  use(request: AppRequest, response: Response, next: NextFunction): void {
    const traceId = randomUUID();
    const startedAt = Date.now();
    request.traceId = traceId;
    response.setHeader('X-Request-Id', traceId);

    response.on('finish', () => {
      this.logger.log({
        event: 'request.completed',
        traceId,
        method: request.method,
        // Path without the query string, which may carry search terms.
        path: request.path,
        status: response.statusCode,
        durationMs: Date.now() - startedAt,
        actorId: request.auth?.userId,
      });
    });
    next();
  }
}
