'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Inline, Stack, Textarea } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { TransferStatus } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

export interface TransferActionsProps {
  readonly transferId: string;
  readonly status: TransferStatus;
  /** What the caller's permissions and role in the transfer allow; the server checks again. */
  readonly canApprove: boolean;
  readonly canAcknowledge: boolean;
  readonly canCancel: boolean;
}

type ReasonAction = 'reject' | 'cancel';

const REASON_LABELS: Readonly<Record<ReasonAction, { open: string; confirm: string }>> = {
  reject: { open: 'Reject', confirm: 'Confirm rejection' },
  cancel: { open: 'Cancel transfer', confirm: 'Confirm cancellation' },
};

/** The workflow buttons a transfer offers in its current state. */
export function TransferActions({
  transferId,
  status,
  canApprove,
  canAcknowledge,
  canCancel,
}: TransferActionsProps): ReactNode {
  const router = useRouter();
  const [reasonFor, setReasonFor] = useState<ReasonAction>();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  const offerApprove = canApprove && status === 'pending_approval';
  const offerAcknowledge = canAcknowledge && status === 'pending_acknowledgement';
  const offerCancel =
    canCancel && (status === 'pending_approval' || status === 'pending_acknowledgement');
  if (!offerApprove && !offerAcknowledge && !offerCancel) return null;

  async function send(action: string, body?: { reason: string }): Promise<void> {
    if (isBusy) return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      await apiRequest('POST', `/transfers/${transferId}/${action}`, body);
      setReasonFor(undefined);
      router.refresh();
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  function onReasonSubmit(event: FormEvent<HTMLFormElement>, action: ReasonAction): void {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed === '') {
      setReasonError('Enter a reason.');
      return;
    }
    setReasonError(undefined);
    void send(action, { reason: trimmed });
  }

  return (
    <Stack>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Inline>
        {offerAcknowledge ? (
          <Button isBusy={isBusy} onClick={() => void send('acknowledge')}>
            Acknowledge receipt
          </Button>
        ) : null}
        {offerApprove ? (
          <>
            <Button isBusy={isBusy} onClick={() => void send('approve')}>
              Approve
            </Button>
            <Button variant="secondary" onClick={() => setReasonFor('reject')}>
              {REASON_LABELS.reject.open}
            </Button>
          </>
        ) : null}
        {offerCancel ? (
          <Button variant="secondary" onClick={() => setReasonFor('cancel')}>
            {REASON_LABELS.cancel.open}
          </Button>
        ) : null}
      </Inline>
      {reasonFor === undefined ? null : (
        <Form
          onSubmit={(event) => onReasonSubmit(event, reasonFor)}
          aria-label={REASON_LABELS[reasonFor].open}
          noValidate
        >
          <Field label="Reason" hint="Kept on the transfer record." error={reasonError}>
            {(control) => (
              <Textarea
                {...control}
                maxLength={500}
                value={reason}
                onChange={(event) => setReason(event.currentTarget.value)}
              />
            )}
          </Field>
          <FormActions>
            <Button type="submit" isBusy={isBusy}>
              {REASON_LABELS[reasonFor].confirm}
            </Button>
          </FormActions>
        </Form>
      )}
    </Stack>
  );
}
