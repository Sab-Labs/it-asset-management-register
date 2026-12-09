import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * An error the API reports to the client on purpose: a stable machine-readable code
 * and a message that is safe to show. Anything else becomes a generic 500.
 */
export class AppError extends HttpException {
  constructor(
    status: HttpStatus,
    public readonly code: string,
    message: string,
  ) {
    super(message, status);
  }
}

export function badRequest(code: string, message: string): AppError {
  return new AppError(HttpStatus.BAD_REQUEST, code, message);
}

export function unauthenticated(
  code = 'UNAUTHENTICATED',
  message = 'Authentication is required',
): AppError {
  return new AppError(HttpStatus.UNAUTHORIZED, code, message);
}

export function forbidden(
  code = 'FORBIDDEN',
  message = 'You do not have permission to do this',
): AppError {
  return new AppError(HttpStatus.FORBIDDEN, code, message);
}

export function notFound(message = 'Not found'): AppError {
  return new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', message);
}

export function conflict(code: string, message: string): AppError {
  return new AppError(HttpStatus.CONFLICT, code, message);
}
