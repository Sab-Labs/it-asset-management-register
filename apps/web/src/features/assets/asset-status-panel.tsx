'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Inline, Text, Textarea } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { AssetStatus } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

export interface AssetStatusPanelProps {
  readonly asset: { readonly id: string; readonly status: AssetStatus; readonly updatedAt: string };
}

/** The manual changes allowed here; every other status change belongs to a workflow. */
const ACTIONS: Partial<Record<AssetStatus, { label: string; target: AssetStatus }>> = {
  available: { label: 'Mark as lost', target: 'lost' },
  lost: { label: 'Mark as found', target: 'available' },
};

export function AssetStatusPanel({ asset }: AssetStatusPanelProps): ReactNode {
  const router = useRouter();
  const action = ACTIONS[asset.status];
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<string>();

  if (action === undefined) {
    return <Text muted>This asset&apos;s status changes through its workflow.</Text>;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy || action === undefined) return;
    const trimmed = reason.trim();
    if (trimmed === '') {
      setReasonError('Enter a reason.');
      return;
    }
    setReasonError(undefined);
    setOutcome(undefined);
    setIsBusy(true);
    try {
      await apiRequest('PATCH', `/assets/${asset.id}/status`, {
        status: action.target,
        reason: trimmed,
        expectedUpdatedAt: asset.updatedAt,
      });
      // Close and clear the form: the refreshed asset offers the opposite action, which must
      // start empty rather than inherit this reason and be one click from undoing the change.
      setIsOpen(false);
      setReason('');
      setNotice('Status changed.');
      router.refresh();
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  if (!isOpen) {
    return (
      <Inline>
        <Button
          onClick={() => {
            setNotice(undefined);
            setIsOpen(true);
          }}
        >
          {action.label}
        </Button>
        {notice === undefined ? null : <Alert tone="success">{notice}</Alert>}
      </Inline>
    );
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label={action.label}>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Field label="Reason" hint="Kept in the asset's history." error={reasonError}>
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
          Confirm
        </Button>
      </FormActions>
    </Form>
  );
}
