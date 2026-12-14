import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { apiInternalUrl, serverGet } from './server-api';

vi.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ toString: () => 'access_token=synthetic-token' }),
}));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetchMock.mockReset();
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('apiInternalUrl', () => {
  it('defaults to the local API', () => {
    vi.stubEnv('API_INTERNAL_URL', undefined);
    expect(apiInternalUrl()).toBe('http://127.0.0.1:3001');
  });

  it('uses API_INTERNAL_URL when set', () => {
    vi.stubEnv('API_INTERNAL_URL', 'http://api.internal.test:4000');
    expect(apiInternalUrl()).toBe('http://api.internal.test:4000');
  });
});

describe('serverGet', () => {
  it('forwards only the cookies, never caches, and returns the data', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { id: 'u1' }));

    const result = await serverGet<{ id: string }>('/auth/me');

    expect(result).toEqual({ ok: true, data: { id: 'u1' } });
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:3001/api/v1/auth/me', {
      headers: { accept: 'application/json', cookie: 'access_token=synthetic-token' },
      cache: 'no-store',
      signal: expect.any(AbortSignal) as AbortSignal,
    });
  });

  it('returns the API error contract on a refusal', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(403, { code: 'FORBIDDEN', message: 'Forbidden', traceId: 't-1', details: [] }),
    );

    const result = await serverGet('/users');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeInstanceOf(ApiError);
    expect(result.error.status).toBe(403);
    expect(result.error.code).toBe('FORBIDDEN');
    expect(result.error.traceId).toBe('t-1');
  });

  it('treats a body that is not JSON as an unexpected response', async () => {
    fetchMock.mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 }));

    const result = await serverGet('/users');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(502);
    expect(result.error.code).toBe('UNEXPECTED_RESPONSE');
  });

  it('reports an unreachable API as 503 without throwing', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const result = await serverGet('/users');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(503);
    expect(result.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  // CC-03: a stalled API must not hold a page render forever.
  it('gives up after its time limit and reports TIMEOUT', async () => {
    fetchMock.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));

    const result = await serverGet('/users');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(504);
    expect(result.error.code).toBe('TIMEOUT');
  });

  it('bounds every call with a time limit', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(jsonResponse(200, {}));

    await serverGet('/users');

    expect(timeout).toHaveBeenCalledWith(10_000);
  });

  it('treats a successful reply that is not JSON as an unexpected response', async () => {
    fetchMock.mockResolvedValue(new Response('<html>ok</html>', { status: 200 }));

    const result = await serverGet('/users');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(502);
    expect(result.error.code).toBe('UNEXPECTED_RESPONSE');
  });
});
