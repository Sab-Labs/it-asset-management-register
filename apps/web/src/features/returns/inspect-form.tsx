'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Select, Textarea } from '@/design-system';
import { CONDITION_LABELS } from '@/features/assets/asset-format';
import { describeError } from '@/lib/api-error';
import type { AssetCondition, InspectionOutcome } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { OUTCOMES, OUTCOME_LABELS } from './return-format';

const CONDITIONS: readonly AssetCondition[] = ['new', 'good', 'fair', 'damaged'];

/** BR-19, BR-20: the inspection decides whether the asset is Available again. */
export function InspectForm({ returnId }: { readonly returnId: string }): ReactNode {
  const router = useRouter();
  const [outcome, setOutcome] = useState<InspectionOutcome>('available');
  const [condition, setCondition] = useState<AssetCondition>('good');
  const [notes, setNotes] = useState('');
  const [notesError, setNotesError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    const trimmed = notes.trim();
    if (outcome === 'lost' && trimmed === '') {
      setNotesError('Say what is known when marking the asset lost.');
      return;
    }
    setNotesError(undefined);
    setFailure(undefined);
    setIsBusy(true);
    try {
      await apiRequest('POST', `/returns/${returnId}/inspect`, {
        outcome,
        condition,
        ...(trimmed === '' ? {} : { notes: trimmed }),
      });
      router.refresh();
    } catch (caught: unknown) {
      setFailure(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Inspect returned asset" noValidate>
      {failure === undefined ? null : <Alert tone="danger">{failure}</Alert>}
      <Field label="Outcome" hint="The asset's next status.">
        {(control) => (
          <Select
            {...control}
            value={outcome}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const match = OUTCOMES.find((key) => key === value);
              if (match !== undefined) setOutcome(match);
            }}
          >
            {OUTCOMES.map((value) => (
              <option key={value} value={value}>
                {OUTCOME_LABELS[value]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Condition found">
        {(control) => (
          <Select
            {...control}
            value={condition}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const match = CONDITIONS.find((key) => key === value);
              if (match !== undefined) setCondition(match);
            }}
          >
            {CONDITIONS.map((value) => (
              <option key={value} value={value}>
                {CONDITION_LABELS[value]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Inspection notes" hint="Required when the asset is lost." error={notesError}>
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
        <Button type="submit" isBusy={isBusy}>
          Record inspection
        </Button>
      </FormActions>
    </Form>
  );
}
