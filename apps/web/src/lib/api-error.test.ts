import { describe, expect, it } from 'vitest';
import { ApiError, describeError, parseErrorBody } from './api-error';

describe('parseErrorBody', () => {
  it('reads the API error contract', () => {
    expect(parseErrorBody({ code: 'X', message: 'm', traceId: 't' })).toEqual({
      code: 'X',
      message: 'm',
      traceId: 't',
    });
  });

  it('keeps string details', () => {
    expect(
      parseErrorBody({ code: 'X', message: 'm', traceId: 't', details: ['a', 'b'] })?.details,
    ).toEqual(['a', 'b']);
  });

  it('drops details that are not all strings', () => {
    expect(
      parseErrorBody({ code: 'X', message: 'm', traceId: 't', details: ['a', 1] }),
    ).not.toHaveProperty('details');
  });

  it.each([undefined, null, 'text', 42, { code: 'X' }, { code: 1, message: 'm', traceId: 't' }])(
    'rejects %j',
    (value) => {
      expect(parseErrorBody(value)).toBeUndefined();
    },
  );
});

describe('describeError', () => {
  const error = (
    status: number,
    code: string,
    extra: Partial<{ details: string[]; traceId: string }> = {},
  ) => new ApiError(status, { code, message: 'Raw API message', traceId: 'trace-1', ...extra });

  it('uses a fixed message for known codes', () => {
    expect(describeError(error(409, 'STALE_UPDATE'))).toBe(
      'Someone else changed this record. Reload the page and try again.',
    );
  });

  it('falls back to the API message for unknown 4xx codes', () => {
    expect(describeError(error(409, 'LAST_SUPER_ADMIN'))).toBe('Raw API message');
  });

  it('hides the message of a server error and gives only a reference', () => {
    expect(describeError(error(500, 'INTERNAL_ERROR'))).toBe(
      'Something went wrong on our side. Reference: trace-1.',
    );
  });

  it('adds validation details', () => {
    expect(
      describeError(error(400, 'VALIDATION_FAILED', { details: ['email must be an email'] })),
    ).toBe('Some fields are not valid. email must be an email');
  });

  it('describes a network failure', () => {
    expect(describeError(new TypeError('fetch failed'))).toMatch(/could not be reached/);
  });

  // CC-03: the API and the clients use these codes for an unreachable or slow service.
  it.each([
    ['SERVICE_UNAVAILABLE', 503, /could not be reached/],
    ['TIMEOUT', 504, /took too long/],
    ['TIMEOUT', 503, /took too long/],
  ])('describes %s (%i) without internals', (code, status, message) => {
    const described = describeError(error(status, code, { traceId: 'trace-1' }));
    expect(described).toMatch(message);
    expect(described).toContain('Reference: trace-1.');
  });

  it('describes a failure the browser raised itself, with no reference', () => {
    expect(describeError(new ApiError(504, undefined, 'TIMEOUT'))).toBe(
      'The service took too long to answer. Try again.',
    );
    expect(new ApiError(503, undefined, 'SERVICE_UNAVAILABLE').code).toBe('SERVICE_UNAVAILABLE');
  });

  it('uses a generic message when the body is not the contract', () => {
    const unknown = new ApiError(502, undefined);
    expect(unknown.code).toBe('UNEXPECTED_RESPONSE');
    expect(describeError(unknown)).toBe('Something went wrong on our side.');
  });
});
