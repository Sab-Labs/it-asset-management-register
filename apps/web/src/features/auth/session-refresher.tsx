'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { CenteredPanel, LoadingBlock } from '@/design-system';
import { refreshSession } from '@/lib/client-api';

const ATTEMPT_KEY = 'itam.refreshAttemptAt';
const RETRY_WINDOW_MS = 10_000;

export function clearRefreshAttempt(): void {
  window.sessionStorage.removeItem(ATTEMPT_KEY);
}

/**
 * The server could not read a session. The refresh cookie only travels to the auth endpoints,
 * so the browser renews the session itself, then reloads the page data, or goes to sign-in.
 * A second failure within a few seconds goes straight to sign-in, so this never loops.
 */
export function SessionRefresher(): ReactNode {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const loginHref = `/login?next=${encodeURIComponent(pathname)}`;
    const lastAttempt = Number(window.sessionStorage.getItem(ATTEMPT_KEY) ?? '0');
    if (Date.now() - lastAttempt < RETRY_WINDOW_MS) {
      clearRefreshAttempt();
      router.replace(loginHref);
      return;
    }
    window.sessionStorage.setItem(ATTEMPT_KEY, String(Date.now()));
    void refreshSession().then((renewed) => {
      if (renewed) {
        router.refresh();
      } else {
        clearRefreshAttempt();
        router.replace(loginHref);
      }
    });
  }, [pathname, router]);

  return (
    <CenteredPanel>
      <LoadingBlock label="Restoring your session" />
    </CenteredPanel>
  );
}
