import { ApiError, parseErrorBody } from './api-error';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

let refreshInFlight: Promise<boolean> | undefined;

/** Renews the session once, sharing one request between callers that hit 401 together. */
export function refreshSession(): Promise<boolean> {
  refreshInFlight ??= fetch('/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'same-origin',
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
  let response = await send(method, path, body);
  if (response.status === 401 && options.retryOnUnauthorized !== false) {
    if (await refreshSession()) {
      response = await send(method, path, body);
    }
  }
  const text = await response.text();
  const parsed: unknown = text === '' ? undefined : JSON.parse(text);
  if (!response.ok) {
    throw new ApiError(response.status, parseErrorBody(parsed));
  }
  // The API is the trusted source of this shape; its DTOs define it.
  return parsed as T;
}
