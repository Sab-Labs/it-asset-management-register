import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { apiRequest, refreshSession } from './client-api';

function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

function mockFetch(...responses: Response[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const calledUrls = (fetchMock: ReturnType<typeof mockFetch>): string[] =>
  fetchMock.mock.calls.map(([url]) => String(url));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('sends JSON to the same-origin API and returns the body', async () => {
    const fetchMock = mockFetch(jsonResponse(200, { id: 'u1' }));
    await expect(apiRequest('PATCH', '/users/u1', { email: 'a@example.test' })).resolves.toEqual({
      id: 'u1',
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/users/u1');
    expect(init?.method).toBe('PATCH');
    expect(init?.credentials).toBe('same-origin');
    expect(init?.body).toBe('{"email":"a@example.test"}');
  });

  it('sends a form as multipart, letting the browser set the boundary', async () => {
    const fetchMock = mockFetch(jsonResponse(201, { id: 'd1' }));
    const form = new FormData();
    form.append('kind', 'invoice');

    await apiRequest('POST', '/assets/a1/documents', form);

    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.body).toBe(form);
    expect(init?.headers).toEqual({ accept: 'application/json' });
  });

  it('sends DELETE and accepts an empty 204', async () => {
    const fetchMock = mockFetch(new Response(null, { status: 204 }));

    await expect(apiRequest('DELETE', '/assets/a1/documents/d1')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('DELETE');
  });

  it('returns undefined for an empty response', async () => {
    mockFetch(jsonResponse(204));
    await expect(apiRequest('POST', '/auth/logout')).resolves.toBeUndefined();
  });

  it('refreshes once on 401 and retries the request', async () => {
    const fetchMock = mockFetch(jsonResponse(401), jsonResponse(204), jsonResponse(200, { ok: 1 }));
    await expect(apiRequest('GET', '/users')).resolves.toEqual({ ok: 1 });
    expect(calledUrls(fetchMock)).toEqual([
      '/api/v1/users',
      '/api/v1/auth/refresh',
      '/api/v1/users',
    ]);
  });

  it('gives up with the 401 when the refresh is refused, without a second retry', async () => {
    const fetchMock = mockFetch(
      jsonResponse(401, { code: 'UNAUTHENTICATED', message: 'm', traceId: 't' }),
      jsonResponse(401),
    );
    await expect(apiRequest('GET', '/users')).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not refresh when told not to, such as on sign-in', async () => {
    const fetchMock = mockFetch(
      jsonResponse(401, { code: 'INVALID_CREDENTIALS', message: 'm', traceId: 't' }),
    );
    await expect(
      apiRequest('POST', '/auth/login', {}, { retryOnUnauthorized: false }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws the API error contract for other failures', async () => {
    mockFetch(jsonResponse(409, { code: 'STALE_UPDATE', message: 'm', traceId: 't' }));
    await expect(apiRequest('PATCH', '/users/u1', {})).rejects.toMatchObject({
      status: 409,
      code: 'STALE_UPDATE',
      traceId: 't',
    });
  });
});

describe('refreshSession', () => {
  it('shares one refresh between callers that ask together', async () => {
    const fetchMock = mockFetch(jsonResponse(204));
    const results = await Promise.all([refreshSession(), refreshSession()]);
    expect(results).toEqual([true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports failure when the network is down', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(refreshSession()).resolves.toBe(false);
  });

  it('gives up after its time limit', async () => {
    const fetchMock = mockFetch(jsonResponse(200));
    await refreshSession();
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });
});

// CC-03: every failure reaches the caller as an ApiError with a stable code, within a time limit.
describe('apiRequest failures', () => {
  it('reports a reply that is not JSON as UNEXPECTED_RESPONSE, keeping its status', async () => {
    mockFetch(new Response('<html>bad gateway</html>', { status: 502 }));
    await expect(apiRequest('GET', '/users')).rejects.toMatchObject({
      status: 502,
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('reports a successful reply that is not JSON as UNEXPECTED_RESPONSE', async () => {
    mockFetch(new Response('<html>ok</html>', { status: 200 }));
    const failure = apiRequest('GET', '/users');
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status: 502, code: 'UNEXPECTED_RESPONSE' });
  });

  it('reports an unreachable API as SERVICE_UNAVAILABLE', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')));
    const failure = apiRequest('GET', '/users');
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  });

  it('reports a call that runs out of time as TIMEOUT', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new DOMException('timed out', 'TimeoutError')),
    );
    await expect(apiRequest('POST', '/assets', {})).rejects.toMatchObject({
      status: 504,
      code: 'TIMEOUT',
    });
  });

  it('bounds JSON calls at 15 seconds and uploads at 2 minutes', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = mockFetch(jsonResponse(200, {}), jsonResponse(201, {}));

    await apiRequest('GET', '/users');
    await apiRequest('POST', '/assets/a1/documents', new FormData());

    expect(timeout.mock.calls).toEqual([[15_000], [120_000]]);
    expect(fetchMock.mock.calls.every(([, init]) => init?.signal instanceof AbortSignal)).toBe(
      true,
    );
    timeout.mockRestore();
  });
});
