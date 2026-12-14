import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  HttpException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { conflict } from './app-error';

const TRACE_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

interface Captured {
  status: number | undefined;
  body: unknown;
}

interface FakeRequest {
  traceId?: string;
  method?: string;
  path?: string;
  body?: unknown;
  auth?: { userId: string };
}

function run(exception: unknown, request: FakeRequest = { traceId: TRACE_ID }): Captured {
  const captured: Captured = { status: undefined, body: undefined };
  const response = {
    status(code: number) {
      captured.status = code;
      return response;
    },
    json(body: unknown) {
      captured.body = body;
      return response;
    },
  };
  const host = {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return captured;
}

function namedError(name: string, fields: Record<string, unknown>): Error {
  const error = new Error('internal detail: SELECT * FROM users');
  error.name = name;
  return Object.assign(error, fields);
}

describe('AllExceptionsFilter', () => {
  let errorLog: jest.SpyInstance;
  let warnLog: jest.SpyInstance;

  beforeEach(() => {
    errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    warnLog = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorLog.mockRestore();
    warnLog.mockRestore();
  });

  it.each<[string, HttpException, number, string]>([
    ['a missing session', new UnauthorizedException(), 401, 'UNAUTHENTICATED'],
    ['a refused permission', new ForbiddenException(), 403, 'FORBIDDEN'],
  ])(
    'logs %s as an authz.denied security event without request content',
    (_label, exception, status, code) => {
      run(exception, {
        traceId: TRACE_ID,
        method: 'GET',
        path: '/api/v1/users',
        body: { password: 'synthetic-secret' },
        auth: { userId: 'user-1' },
      });
      expect(warnLog).toHaveBeenCalledTimes(1);
      expect(warnLog).toHaveBeenCalledWith({
        event: 'authz.denied',
        traceId: TRACE_ID,
        status,
        code,
        method: 'GET',
        path: '/api/v1/users',
        actorId: 'user-1',
      });
      expect(JSON.stringify(warnLog.mock.calls)).not.toContain('synthetic-secret');
    },
  );

  it('logs no security event for other refusals', () => {
    run(conflict('EMAIL_TAKEN', 'That email is already in use'));
    run(new BadRequestException(['bad']));
    expect(warnLog).not.toHaveBeenCalled();
  });

  it('passes an application error through with its code, message and the trace id', () => {
    expect(run(conflict('EMAIL_TAKEN', 'That email is already in use'))).toEqual({
      status: 409,
      body: { code: 'EMAIL_TAKEN', message: 'That email is already in use', traceId: TRACE_ID },
    });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('reports validation messages as details', () => {
    const result = run(new BadRequestException(['email must be an email', 42]));

    expect(result).toEqual({
      status: 400,
      body: {
        code: 'VALIDATION_FAILED',
        message: 'The request failed validation',
        traceId: TRACE_ID,
        details: ['email must be an email'],
      },
    });
  });

  it('replaces the text of a framework error with a fixed message', () => {
    const result = run(new BadRequestException('Unexpected token } in JSON at position 9'));

    expect(result.body).toEqual({
      code: 'BAD_REQUEST',
      message: 'The request is not valid',
      traceId: TRACE_ID,
    });
  });

  it('handles a framework error whose response is a plain string', () => {
    expect(run(new HttpException('teapot detail', 400)).body).toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('gives an unlisted client error a generic code', () => {
    expect(run(new GoneException('internal detail'))).toEqual({
      status: 410,
      body: { code: 'REQUEST_FAILED', message: 'Failed', traceId: TRACE_ID },
    });
  });

  it('hides a framework server error and logs it', () => {
    expect(run(new ServiceUnavailableException('db host 10.0.0.5 down'))).toEqual({
      status: 500,
      body: { code: 'INTERNAL_ERROR', message: 'Something went wrong', traceId: TRACE_ID },
    });
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['P2002', 409, 'CONFLICT'],
    ['P2003', 409, 'CONFLICT'],
    ['P2025', 404, 'NOT_FOUND'],
    ['P2034', 409, 'CONFLICT'],
    ['P2010', 500, 'INTERNAL_ERROR'],
  ])('maps database error %s to %i %s without its text', (prismaCode, status, code) => {
    const result = run(namedError('PrismaClientKnownRequestError', { code: prismaCode }));

    expect(result.status).toBe(status);
    expect(result.body).toMatchObject({ code });
    expect(JSON.stringify(result.body)).not.toContain('SELECT');
  });

  // A serialization failure or deadlock raised at COMMIT reaches the filter from the pg driver
  // adapter unwrapped, not as P2034; it is still a concurrent change and answers 409.
  it('maps a driver write conflict to 409 CONFLICT without its text', () => {
    const result = run(
      namedError('DriverAdapterError', { cause: { kind: 'TransactionWriteConflict' } }),
    );

    expect(result.status).toBe(409);
    expect(result.body).toMatchObject({ code: 'CONFLICT' });
    expect(JSON.stringify(result.body)).not.toContain('SELECT');
  });

  it('keeps other driver adapter errors as 500', () => {
    expect(
      run(namedError('DriverAdapterError', { cause: { kind: 'TableDoesNotExist' } })).status,
    ).toBe(500);
    expect(run(namedError('DriverAdapterError', { cause: undefined })).status).toBe(500);
    expect(run(namedError('Error', { cause: { kind: 'TransactionWriteConflict' } })).status).toBe(
      500,
    );
  });

  // CC-03: an unreachable or overloaded database is a temporary outage, not a server bug.
  it.each([
    ['PrismaClientKnownRequestError', { code: 'P1001' }],
    ['PrismaClientKnownRequestError', { code: 'P1002' }],
    ['PrismaClientKnownRequestError', { code: 'P1017' }],
    ['PrismaClientKnownRequestError', { code: 'P2024' }],
    ['PrismaClientInitializationError', { errorCode: 'P1001' }],
    ['DriverAdapterError', { cause: { kind: 'DatabaseNotReachable' } }],
  ])('maps an unreachable database (%s %j) to 503 SERVICE_UNAVAILABLE', (name, fields) => {
    const result = run(namedError(name, fields));

    expect(result.status).toBe(503);
    expect(result.body).toEqual({
      code: 'SERVICE_UNAVAILABLE',
      message: 'The service is temporarily unavailable. Try again shortly',
      traceId: TRACE_ID,
    });
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['P2039', { code: 'P2039', meta: { driverAdapterError: { cause: { code: '57014' } } } }],
    ['P2010', { code: 'P2010', meta: { driverAdapterError: { cause: { code: '57014' } } } }],
    ['P2028', { code: 'P2028' }],
    ['P1008', { code: 'P1008' }],
  ])('maps a database timeout (%s) to 503 TIMEOUT without its text', (_label, fields) => {
    const result = run(namedError('PrismaClientKnownRequestError', fields));

    expect(result.status).toBe(503);
    expect(result.body).toEqual({
      code: 'TIMEOUT',
      message: 'The request took too long. Try again',
      traceId: TRACE_ID,
    });
    expect(JSON.stringify(result.body)).not.toContain('SELECT');
  });

  it('keeps other cancelled or failed raw queries as 500', () => {
    const other = { code: 'P2010', meta: { driverAdapterError: { cause: { code: '42P01' } } } };
    expect(run(namedError('PrismaClientKnownRequestError', other)).status).toBe(500);
    expect(
      run(namedError('PrismaClientKnownRequestError', { code: 'P2010', meta: null })).status,
    ).toBe(500);
    expect(run(namedError('PrismaClientInitializationError', { errorCode: 'P1000' })).status).toBe(
      500,
    );
    expect(run(namedError('PrismaClientInitializationError', { errorCode: 7 })).status).toBe(500);
    expect(run(namedError('Error', { cause: { kind: 'DatabaseNotReachable' } })).status).toBe(500);
  });

  it('does not trust a code on an error that is not a database error', () => {
    expect(run(namedError('Error', { code: 'P2002' })).status).toBe(500);
    expect(run(namedError('PrismaClientKnownRequestError', { code: 2002 })).status).toBe(500);
  });

  it.each([
    ['entity.too.large', 413, 'PAYLOAD_TOO_LARGE'],
    ['entity.parse.failed', 400, 'BAD_REQUEST'],
    ['charset.unsupported', 415, 'UNSUPPORTED_MEDIA_TYPE'],
  ])('maps body parser error %s to %i %s', (type, status, code) => {
    const result = run(namedError('Error', { type }));

    expect(result.status).toBe(status);
    expect(result.body).toMatchObject({ code });
  });

  it('treats an unknown body parser type as an internal error', () => {
    expect(run(namedError('Error', { type: 'something.else' })).status).toBe(500);
    expect(run(namedError('Error', { type: 413 })).status).toBe(500);
  });

  it('hides anything else, including values that are not errors', () => {
    for (const thrown of [new Error('C:\\app\\src\\secret.ts:12'), 'a string', undefined, null]) {
      const result = run(thrown);

      expect(result).toEqual({
        status: 500,
        body: { code: 'INTERNAL_ERROR', message: 'Something went wrong', traceId: TRACE_ID },
      });
    }
    expect(errorLog).toHaveBeenCalledTimes(4);
  });

  it('still answers when the request has no trace id', () => {
    expect(run(new Error('x'), {}).body).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong',
    });
  });
});
