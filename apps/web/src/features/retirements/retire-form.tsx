'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Alert,
  Button,
  Field,
  Form,
  FormActions,
  Inline,
  Input,
  Text,
  Textarea,
} from '@/design-system';
import { describeError } from '@/lib/api-error';
import { apiRequest } from '@/lib/client-api';
import {
  DisposalFields,
  EMPTY_DISPOSAL,
  disposalBody,
  disposalValueError,
} from './disposal-fields';
import type { DisposalValues } from './disposal-fields';

export interface RetireFormProps {
  readonly asset: { readonly id: string; readonly updatedAt: string };
  readonly today: string;
  readonly currency: string;
}

/** FUN-22, BR-35: retirement needs a reason; disposal may be recorded now or later (RTR-2). */
export function RetireForm({ asset, today, currency }: RetireFormProps): ReactNode {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [retirementDate, setRetirementDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [disposal, setDisposal] = useState<DisposalValues>(EMPTY_DISPOSAL);
  const [reasonError, setReasonError] = useState<string>();
  const [valueError, setValueError] = useState<string>();
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  if (!isOpen) {
    return (
      <Inline>
        <Button variant="danger" onClick={() => setIsOpen(true)}>
          Retire asset
        </Button>
      </Inline>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    const trimmed = reason.trim();
    const moneyError = disposalValueError(disposal);
    setReasonError(trimmed === '' ? 'Enter a reason.' : undefined);
    setValueError(moneyError);
    if (trimmed === '' || moneyError !== undefined) return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      const trimmedNotes = notes.trim();
      const chosen = disposalBody(disposal);
      // Optional fields are left out when empty: retirement takes no nulls.
      await apiRequest('POST', `/assets/${asset.id}/retirement`, {
        reason: trimmed,
        retirementDate,
        ...(chosen.disposalMethod === null ? {} : { disposalMethod: chosen.disposalMethod }),
        ...(chosen.disposalDate === null ? {} : { disposalDate: chosen.disposalDate }),
        ...(chosen.disposalValue === null ? {} : { disposalValue: chosen.disposalValue }),
        ...(trimmedNotes === '' ? {} : { notes: trimmedNotes }),
        expectedUpdatedAt: asset.updatedAt,
      });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Retire asset" noValidate>
      <Text muted>
        A retired asset keeps its history but cannot be allocated, moved, repaired or edited again.
      </Text>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Field label="Reason" error={reasonError}>
        {(control) => (
          <Textarea
            {...control}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Retirement date">
        {(control) => (
          <Input
            {...control}
            type="date"
            max={today}
            value={retirementDate}
            onChange={(event) => setRetirementDate(event.currentTarget.value)}
          />
        )}
      </Field>
      <DisposalFields
        values={disposal}
        onChange={setDisposal}
        valueError={valueError}
        today={today}
        currency={currency}
      />
      <Field label="Notes">
        {(control) => (
          <Textarea
            {...control}
            maxLength={1000}
            value={notes}
            onChange={(event) => setNotes(event.currentTarget.value)}
          />
        )}
      </Field>
      <FormActions>
        <Button type="submit" variant="danger" isBusy={isBusy}>
          Confirm retirement
        </Button>
      </FormActions>
    </Form>
  );
}
