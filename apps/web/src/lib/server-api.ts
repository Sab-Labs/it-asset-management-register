import { cookies } from 'next/headers';
import { ApiError, parseErrorBody } from './api-error';

/** Where server components reach the API directly. The browser goes through the /api rewrite. */
export function apiInternalUrl(): string {
  return process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001';
}

export type ServerResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: ApiError };

/**
 * Reads from the API on behalf of the signed-in browser, forwarding only its cookies.
 * Returns failures instead of throwing, so pages decide between sign-in, 403 and 404.
 */
export async function serverGet<T>(path: string): Promise<ServerResult<T>> {
  const cookieHeader = (await cookies()).toString();
  let response: Response;
  try {
    response = await fetch(`${apiInternalUrl()}/api/v1${path}`, {
      headers: { accept: 'application/json', cookie: cookieHeader },
      cache: 'no-store',
    });
  } catch {
    return { ok: false, error: new ApiError(503, undefined) };
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    return { ok: false, error: new ApiError(response.status, parseErrorBody(body)) };
  }
  // The API is the trusted source of this shape; its DTOs define it.
  return { ok: true, data: body as T };
}
