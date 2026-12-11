'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Input, Select, Textarea } from '@/design-system';
import { CONDITION_LABELS } from '@/features/assets/asset-format';
import { describeError } from '@/lib/api-error';
import type { AssetCondition } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

const CONDITIONS: readonly AssetCondition[] = ['new', 'good', 'fair', 'damaged'];

export interface ReturnFormProps {
  readonly assignmentId: string;
  /** Today in the organization's time zone and the allocation date bound the return date (RET-2). */
  readonly today: string;
  readonly allocatedOn: string;
}

/** REQ Module 7 steps 3 to 7; the server checks every rule again. */
export function ReturnForm({ assignmentId, today, allocatedOn }: ReturnFormProps): ReactNode {
  const router = useRouter();
  const [returnedOn, setReturnedOn] = useState(today);
  const [condition, setCondition] = useState<AssetCondition>('good');
  const [missingItems, setMissingItems] = useState('');
  const [damageNotes, setDamageNotes] = useState('');
  const [remarks, setRemarks] = useState('');
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  function optional(name: string, value: string): Record<string, string> {
    const trimmed = value.trim();
    return trimmed === '' ? {} : { [name]: trimmed };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      const created = await apiRequest<{ id: string }>('POST', '/returns', {
        assignmentId,
        returnedOn,
        condition,
        ...optional('missingItems', missingItems),
        ...optional('damageNotes', damageNotes),
        ...optional('remarks', remarks),
      });
      router.push(`/returns/${created.id}`);
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Process return" noValidate>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Field label="Return date">
        {(control) => (
          <Input
            {...control}
            type="date"
            min={allocatedOn}
            max={today}
            required
            value={returnedOn}
            onChange={(event) => setReturnedOn(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Condition at return">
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
      <Field label="Missing items" hint="Optional: accessories or parts not returned.">
        {(control) => (
          <Textarea
            {...control}
            maxLength={1000}
            value={missingItems}
            onChange={(event) => setMissingItems(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Damage" hint="Optional: describe any damage.">
        {(control) => (
          <Textarea
            {...control}
            maxLength={1000}
            value={damageNotes}
            onChange={(event) => setDamageNotes(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Remarks" hint="Optional.">
        {(control) => (
          <Textarea
            {...control}
            maxLength={1000}
            value={remarks}
            onChange={(event) => setRemarks(event.currentTarget.value)}
          />
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Complete return
        </Button>
      </FormActions>
    </Form>
  );
}
