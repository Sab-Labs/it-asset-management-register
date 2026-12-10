import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from './app-error';
import type { AppRequest } from './app-request';

export interface ErrorResponseBody {
  readonly code: string;
  readonly message: string;
  readonly traceId: string | undefined;
  readonly details?: readonly string[];
}

interface ErrorSummary {
  readonly status: number;
  readonly code: string;
  readonly message: string;
  readonly details?: readonly string[];
}

// Fixed text per status for errors raised by the framework, so nothing internal leaks.
const FRAMEWORK_ERRORS: Readonly<Record<number, { code: string; message: string }>> = {
  400: { code: 'BAD_REQUEST', message: 'The request is not valid' },
  401: { code: 'UNAUTHENTICATED', message: 'Authentication is required' },
  403: { code: 'FORBIDDEN', message: 'You do not have permission to do this' },
  404: { code: 'NOT_FOUND', message: 'Not found' },
  405: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' },
  409: { code: 'CONFLICT', message: 'The request conflicts with the current state' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'The request is too large' },
  415: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Unsupported media type' },
  429: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later' },
};

const INTERNAL_ERROR: ErrorSummary = {
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  code: 'INTERNAL_ERROR',
  message: 'Something went wrong',
};

// Prisma error codes: https://www.prisma.io/docs/orm/reference/error-reference
const DENIED_STATUSES: ReadonlySet<number> = new Set([
  HttpStatus.UNAUTHORIZED,
  HttpStatus.FORBIDDEN,
]);

const PRISMA_ERRORS: Readonly<Record<string, ErrorSummary>> = {
  P2002: { status: 409, code: 'CONFLICT', message: 'A record with the same value already exists' },
  P2003: { status: 409, code: 'CONFLICT', message: 'The record is referenced by other records' },
  P2025: { status: 404, code: 'NOT_FOUND', message: 'Not found' },
  P2034: { status: 409, code: 'CONFLICT', message: 'The record was changed by someone else' },
};

function getValidationDetails(exception: HttpException): readonly string[] | undefined {
  const body = exception.getResponse();
  if (typeof body !== 'object' || !('message' in body) || !Array.isArray(body.message)) {
    return undefined;
  }
  return body.message.filter((item): item is string => typeof item === 'string');
}

function getPrismaErrorCode(exception: unknown): string | undefined {
  if (
    exception instanceof Error &&
    exception.name === 'PrismaClientKnownRequestError' &&
    'code' in exception &&
    typeof exception.code === 'string'
  ) {
    return exception.code;
  }
  if (isDriverWriteConflict(exception)) {
    return 'P2034';
  }
  return undefined;
}

/**
 * A serialization failure or deadlock (SQLSTATE 40001, 40P01) raised at COMMIT reaches here from
 * the pg driver adapter unwrapped, instead of as P2034. It means the same thing: a concurrent change.
 */
function isDriverWriteConflict(exception: unknown): boolean {
  if (!(exception instanceof Error) || exception.name !== 'DriverAdapterError') return false;
  const cause: unknown = exception.cause;
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'kind' in cause &&
    cause.kind === 'TransactionWriteConflict'
  );
}

// The body parser raises its own error objects, identified by a `type` field.
const BODY_PARSER_STATUS: Readonly<Record<string, number>> = {
  'entity.too.large': 413,
  'entity.parse.failed': 400,
  'entity.verify.failed': 400,
  'encoding.unsupported': 415,
  'charset.unsupported': 415,
  'request.aborted': 400,
  'request.size.invalid': 400,
};

function getBodyParserStatus(exception: unknown): number | undefined {
  if (exception instanceof Error && 'type' in exception && typeof exception.type === 'string') {
    return BODY_PARSER_STATUS[exception.type];
  }
  return undefined;
}

function summarize(exception: unknown): ErrorSummary {
  if (exception instanceof AppError) {
    return { status: exception.getStatus(), code: exception.code, message: exception.message };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const details = status === 400 ? getValidationDetails(exception) : undefined;
    if (details !== undefined) {
      return {
        status,
        code: 'VALIDATION_FAILED',
        message: 'The request failed validation',
        details,
      };
    }
    const known = FRAMEWORK_ERRORS[status];
    if (known !== undefined) {
      return { status, ...known };
    }
    return status >= 500 ? INTERNAL_ERROR : { status, code: 'REQUEST_FAILED', message: 'Failed' };
  }
  const prismaCode = getPrismaErrorCode(exception);
  if (prismaCode !== undefined) {
    return PRISMA_ERRORS[prismaCode] ?? INTERNAL_ERROR;
  }
  const bodyParserStatus = getBodyParserStatus(exception);
  const bodyParserError =
    bodyParserStatus === undefined ? undefined : FRAMEWORK_ERRORS[bodyParserStatus];
  if (bodyParserStatus !== undefined && bodyParserError !== undefined) {
    return { status: bodyParserStatus, ...bodyParserError };
  }
  return INTERNAL_ERROR;
}

/**
 * The single place errors become responses. The client gets a stable code, a safe message
 * and a trace id; stack traces, SQL and paths stay in the server log.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<AppRequest>();
    const response = http.getResponse<Response>();
    const summary = summarize(exception);

    if (summary.status >= 500) {
      this.logger.error(
        { event: 'request.failed', traceId: request.traceId, code: summary.code },
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    if (DENIED_STATUSES.has(summary.status)) {
      // Security event (SECURITY.md section 9): a refused request, for alerting and investigation.
      // Ids and the route only; never the body, query, headers or cookies.
      this.logger.warn({
        event: 'authz.denied',
        traceId: request.traceId,
        status: summary.status,
        code: summary.code,
        method: request.method,
        path: request.path,
        actorId: request.auth?.userId,
      });
    }

    const body: ErrorResponseBody = {
      code: summary.code,
      message: summary.message,
      traceId: request.traceId,
      ...(summary.details === undefined ? {} : { details: summary.details }),
    };
    response.status(summary.status).json(body);
  }
}
