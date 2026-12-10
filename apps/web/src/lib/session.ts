import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { CurrentUser } from './api-types';
import { serverGet } from './server-api';
import type { ServerResult } from './server-api';

/** One /auth/me call per request, shared by the layout and the page. */
export const loadCurrentUser = cache((): Promise<ServerResult<CurrentUser>> =>
  serverGet<CurrentUser>('/auth/me'),
);

/** For pages inside the signed-in layout, which has already handled a missing session. */
export async function requireCurrentUser(): Promise<CurrentUser> {
  const result = await loadCurrentUser();
  if (!result.ok) redirect('/login');
  return result.data;
}
