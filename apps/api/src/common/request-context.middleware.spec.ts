import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { AppRequest } from './app-request';
import { RequestContextMiddleware, SLOW_REQUEST_MS } from './request-context.middleware';

class FakeResponse extends EventEmitter {
  statusCode = 200;
  writableFinished = false;
  readonly headers = new Map<string, string>();
  setHeader(name: string, value: string): this {
    this.headers.set(name, value);
    return this;
  }
}

function start(path = '/api/v1/assets'): { request: AppRequest; response: FakeResponse } {
  const request = { method: 'GET', path, query: { search: 'secret' } } as unknown as AppRequest;
  const response = new FakeResponse();
  const next: NextFunction = jest.fn();
  new RequestContextMiddleware().use(request, response as unknown as Response, next);
  expect(next).toHaveBeenCalledTimes(1);
  return { request, response };
}

describe('RequestContextMiddleware', () => {
  let infoLog: jest.SpyInstance;
  let warnLog: jest.SpyInstance;
  let now: jest.SpyInstance;

  beforeEach(() => {
    infoLog = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    warnLog = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('gives the request a trace id, echoes it, and logs one line when it finishes', () => {
    const { request, response } = start();
    now.mockReturnValue(1_120);
    response.emit('finish');

    expect(request.traceId).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers.get('X-Request-Id')).toBe(request.traceId);
    expect(infoLog).toHaveBeenCalledWith({
      event: 'request.completed',
      traceId: request.traceId,
      method: 'GET',
      path: '/api/v1/assets',
      status: 200,
      durationMs: 120,
      actorId: undefined,
    });
    expect(warnLog).not.toHaveBeenCalled();
    expect(JSON.stringify(infoLog.mock.calls)).not.toContain('secret');
  });

  it('logs a slow request as a warning flagged slow, for alerting (CC-07)', () => {
    const { request, response } = start();
    now.mockReturnValue(1_000 + SLOW_REQUEST_MS);
    response.emit('finish');

    expect(warnLog).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'request.completed',
        traceId: request.traceId,
        durationMs: SLOW_REQUEST_MS,
        slow: true,
      }),
    );
    expect(infoLog).not.toHaveBeenCalled();
  });

  it('keeps a request just under the limit at normal level', () => {
    const { response } = start();
    now.mockReturnValue(1_000 + SLOW_REQUEST_MS - 1);
    response.emit('finish');

    expect(infoLog).toHaveBeenCalledTimes(1);
    expect(warnLog).not.toHaveBeenCalled();
  });

  it('logs a connection closed before the reply as aborted, once', () => {
    const { request, response } = start();
    now.mockReturnValue(1_300);
    response.emit('close');

    expect(warnLog).toHaveBeenCalledTimes(1);
    expect(warnLog).toHaveBeenCalledWith({
      event: 'request.aborted',
      traceId: request.traceId,
      method: 'GET',
      path: '/api/v1/assets',
      durationMs: 300,
      actorId: undefined,
    });
    expect(infoLog).not.toHaveBeenCalled();
  });

  it('does not report a finished request as aborted when the socket then closes', () => {
    const { response } = start();
    response.writableFinished = true;
    response.emit('finish');
    response.emit('close');

    expect(infoLog).toHaveBeenCalledTimes(1);
    expect(warnLog).not.toHaveBeenCalled();
  });
});
