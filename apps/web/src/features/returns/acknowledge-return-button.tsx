'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Button, Stack } from '@/design-system';
import { describeError } from '@/lib/api-error';
import { apiRequest } from '@/lib/client-api';

/** RET-3: the employee confirms the return; it never holds up inspection. */
export function AcknowledgeReturnButton({ returnId }: { readonly returnId: string }): ReactNode {
  const router = useRouter();
  const [failure, setFailure] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  async function acknowledge(): Promise<void> {
    if (isBusy) return;
    setFailure(undefined);
    setIsBusy(true);
    try {
      await apiRequest('POST', `/returns/${returnId}/acknowledge`);
      router.refresh();
    } catch (caught: unknown) {
      setFailure(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Stack>
      {failure === undefined ? null : <Alert tone="danger">{failure}</Alert>}
      <Button isBusy={isBusy} onClick={() => void acknowledge()}>
        Acknowledge return
      </Button>
    </Stack>
  );
}
