'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Form, FormActions } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { AssetRetirement } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { DisposalFields, disposalBody, disposalValueError } from './disposal-fields';
import type { DisposalValues } from './disposal-fields';

export interface DisposalFormProps {
  readonly retirement: AssetRetirement;
  readonly today: string;
  readonly currency: string;
}

/** RTR-2: disposal is often settled after retirement; each change is audited by the API. */
export function DisposalForm({ retirement, today, currency }: DisposalFormProps): ReactNode {
  const router = useRouter();
  const [values, setValues] = useState<DisposalValues>({
    method: retirement.disposalMethod ?? '',
    date: retirement.disposalDate ?? '',
    value: retirement.disposalValue ?? '',
  });
  const [valueError, setValueError] = useState<string>();
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    const moneyError = disposalValueError(values);
    setValueError(moneyError);
    if (moneyError !== undefined) return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      await apiRequest('PATCH', `/assets/${retirement.assetId}/retirement`, {
        ...disposalBody(values),
        expectedUpdatedAt: retirement.updatedAt,
      });
      setOutcome({ tone: 'success', text: 'Disposal saved.' });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Record disposal" noValidate>
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      <DisposalFields
        values={values}
        onChange={setValues}
        valueError={valueError}
        today={today}
        currency={currency}
      />
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Save disposal
        </Button>
      </FormActions>
    </Form>
  );
}
