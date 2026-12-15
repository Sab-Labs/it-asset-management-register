'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Button, Stack } from '@/design-system';
import { describeError } from '@/lib/api-error';
import { apiRequest } from '@/lib/client-api';

function useMarkRead(path: string): {
  readonly isBusy: boolean;
  readonly outcome: string | undefined;
  readonly send: () => Promise<void>;
} {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [outcome, setOutcome] = useState<string>();

  async function send(): Promise<void> {
    if (isBusy) return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      await apiRequest('PATCH', path);
      router.refresh();
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return { isBusy, outcome, send };
}

/** Marks one of your notifications read. */
export function MarkReadButton({ notificationId }: { readonly notificationId: string }): ReactNode {
  const { isBusy, outcome, send } = useMarkRead(`/notifications/${notificationId}/read`);
  return (
    <Stack>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Button variant="secondary" isBusy={isBusy} onClick={() => void send()}>
        Mark read
      </Button>
    </Stack>
  );
}

/** Marks every one of your notifications read. */
export function MarkAllReadButton(): ReactNode {
  const { isBusy, outcome, send } = useMarkRead('/notifications/read-all');
  return (
    <Stack>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Button variant="secondary" isBusy={isBusy} onClick={() => void send()}>
        Mark all read
      </Button>
    </Stack>
  );
}
