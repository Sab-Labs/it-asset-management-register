import { cookies } from 'next/headers';
import { ApiError, parseErrorBody, parseReply, unreachable } from './api-error';

/** A server render waits at most this long for the API (CC-03). */
const SERVER_TIMEOUT_MS = 10_000;

/** Where server components reach the API directly. The browser goes through the /api rewrite. */
export function apiInternalUrl(): string {
  return process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001';
}

export type ServerResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: ApiError };

/**
 * Reads from the API on behalf of the signed-in browser, forwarding only its cookies.
 * Returns failures instead of throwing, so pages decide between sign-in, 403 and 404.
 * Every failure is an ApiError: unreachable (503), out of time (504) or not JSON.
 */
export async function serverGet<T>(path: string): Promise<ServerResult<T>> {
  const cookieHeader = (await cookies()).toString();
  let status: number;
  let text: string;
  try {
    // The signal also bounds reading the body, which can stall after the headers arrive.
    const response = await fetch(`${apiInternalUrl()}/api/v1${path}`, {
      headers: { accept: 'application/json', cookie: cookieHeader },
      cache: 'no-store',
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
    });
    status = response.status;
    text = await response.text();
  } catch (thrown: unknown) {
    return { ok: false, error: unreachable(thrown) };
  }
  const reply = parseReply(status, text);
  if (reply instanceof ApiError) return { ok: false, error: reply };
  if (status < 200 || status >= 300) {
    return { ok: false, error: new ApiError(status, parseErrorBody(reply.value)) };
  }
  // The API is the trusted source of this shape; its DTOs define it.
  return { ok: true, data: reply.value as T };
}
