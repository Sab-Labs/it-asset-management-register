'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, ConfirmDialog, Stack } from '@/design-system';
import type { ConfirmDialogProps } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { LicenseSeat, SoftwareLicense } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

type ActionProps = Omit<ConfirmDialogProps, 'isBusy' | 'onConfirm'> & {
  readonly run: () => Promise<unknown>;
};

/** Asks, runs the request, then reloads the page data or shows why it was refused. */
function ConfirmedAction({ run, ...dialog }: ActionProps): ReactNode {
  const router = useRouter();
  const [failure, setFailure] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  async function confirm(): Promise<void> {
    if (isBusy) return;
    setFailure(undefined);
    setIsBusy(true);
    try {
      await run();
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
      <ConfirmDialog {...dialog} isBusy={isBusy} onConfirm={() => void confirm()} />
    </Stack>
  );
}

export interface ReleaseSeatButtonProps {
  readonly licenceId: string;
  readonly seat: LicenseSeat;
}

export function ReleaseSeatButton({ licenceId, seat }: ReleaseSeatButtonProps): ReactNode {
  return (
    <ConfirmedAction
      triggerLabel="Release"
      title="Release this seat?"
      description={`${seat.employee.fullName} will no longer hold a seat on this licence. The history is kept.`}
      confirmLabel="Release seat"
      run={() => apiRequest('POST', `/software-licenses/${licenceId}/seats/${seat.id}/release`)}
    />
  );
}

/** Closes an open licence, or reopens a closed one. A licence is never deleted (LIC-1). */
export function LicenceStatusAction({ licence }: { readonly licence: SoftwareLicense }): ReactNode {
  const text = licence.isClosed
    ? {
        triggerLabel: 'Reopen licence',
        title: 'Reopen this licence?',
        description: 'It can be edited and its seats assigned again.',
        confirmLabel: 'Reopen this licence',
        confirmVariant: 'primary' as const,
      }
    : {
        triggerLabel: 'Close licence',
        title: 'Close this licence?',
        description:
          'Use this when the licence is no longer needed. Release every seat first. You can reopen it later.',
        confirmLabel: 'Close this licence',
      };
  return (
    <ConfirmedAction
      {...text}
      run={() =>
        apiRequest('PATCH', `/software-licenses/${licence.id}/status`, {
          isClosed: !licence.isClosed,
          expectedUpdatedAt: licence.updatedAt,
        })
      }
    />
  );
}
