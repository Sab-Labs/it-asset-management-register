import { ApiError, parseErrorBody, parseReply, unreachable } from './api-error';

// Time limits for calls from the browser (CC-03); an upload of up to 10 MB gets longer.
const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 120_000;

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

let refreshInFlight: Promise<boolean> | undefined;

/** Renews the session once, sharing one request between callers that hit 401 together. */
export function refreshSession(): Promise<boolean> {
  refreshInFlight ??= fetch('/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshInFlight = undefined;
    });
  return refreshInFlight;
}

function send(method: Method, path: string, body: unknown): Promise<Response> {
  // A form (file upload) goes as multipart; the browser sets its content type and boundary.
  if (body instanceof FormData) {
    return fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
      body,
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
  }
  return fetch(`/api/v1${path}`, {
    method,
    credentials: 'same-origin',
    headers:
      body === undefined
        ? { accept: 'application/json' }
        : { accept: 'application/json', 'content-type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

/**
 * Calls the API from the browser through the same-origin rewrite.
 * A 401 triggers one session refresh and one retry; other failures throw ApiError.
 */
export async function apiRequest<T = void>(
  method: Method,
  path: string,
  body?: unknown,
  options: { readonly retryOnUnauthorized?: boolean } = {},
): Promise<T> {
  let status: number;
  let text: string;
  try {
    let response = await send(method, path, body);
    if (response.status === 401 && options.retryOnUnauthorized !== false) {
      if (await refreshSession()) {
        response = await send(method, path, body);
      }
    }
    status = response.status;
    text = await response.text();
  } catch (thrown: unknown) {
    // No answer at all: the network or the API is down, or the time limit ran out.
    throw unreachable(thrown);
  }
  const reply = parseReply(status, text);
  if (reply instanceof ApiError) throw reply;
  if (status < 200 || status >= 300) {
    throw new ApiError(status, parseErrorBody(reply.value));
  }
  // The API is the trusted source of this shape; its DTOs define it.
  return reply.value as T;
}
