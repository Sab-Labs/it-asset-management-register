import { notFound, redirect } from 'next/navigation';
import type { ServerResult } from './server-api';

/**
 * Turns an API read into page data. Missing records show the not-found page, a lost session
 * goes to sign-in, and a refused permission returns null so the page can say so.
 * Anything else is thrown to the error boundary, which shows no internals.
 */
export function pageData<T>(result: ServerResult<T>): T | null {
  if (result.ok) return result.data;
  const { status } = result.error;
  if (status === 404 || status === 400) notFound();
  if (status === 401) redirect('/login');
  if (status === 403) return null;
  throw result.error;
}
