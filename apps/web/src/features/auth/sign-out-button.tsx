'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/design-system';
import { apiRequest } from '@/lib/client-api';

export function SignOutButton(): ReactNode {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);

  async function signOut(): Promise<void> {
    setIsBusy(true);
    // Leave even if the API is unreachable; the cookies expire on their own.
    await apiRequest('POST', '/auth/logout', undefined, { retryOnUnauthorized: false }).catch(
      () => undefined,
    );
    router.replace('/login');
    router.refresh();
  }

  return (
    <Button variant="ghost" icon="logOut" isBusy={isBusy} onClick={() => void signOut()}>
      Sign out
    </Button>
  );
}
