'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Input } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { AssetDepreciation } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const WHOLE_YEARS = /^\d{1,2}$/;

interface Errors {
  readonly life?: string;
  readonly residual?: string;
}

/** Browser-side checks only; the API checks the same rules again (BR-38). */
function check(life: string, residual: string): Errors {
  const years = Number(life);
  return {
    ...(life === '' || (WHOLE_YEARS.test(life) && years >= 1 && years <= 50)
      ? {}
      : { life: 'Enter whole years from 1 to 50.' }),
    ...(residual === '' || MONEY.test(residual)
      ? {}
      : { residual: 'Enter an amount such as 200.00.' }),
  };
}

export interface DepreciationFormProps {
  readonly depreciation: AssetDepreciation;
  readonly currency: string;
}

/** DPR-1: useful life and residual value; leaving a field empty clears it. */
export function DepreciationForm({ depreciation, currency }: DepreciationFormProps): ReactNode {
  const router = useRouter();
  const [life, setLife] = useState(
    depreciation.usefulLifeYears === null ? '' : String(depreciation.usefulLifeYears),
  );
  const [residual, setResidual] = useState(depreciation.residualValue ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    const lifeText = life.trim();
    const residualText = residual.trim();
    const found = check(lifeText, residualText);
    setErrors(found);
    if (found.life !== undefined || found.residual !== undefined) return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      await apiRequest('PATCH', `/assets/${depreciation.assetId}/depreciation`, {
        usefulLifeYears: lifeText === '' ? null : Number(lifeText),
        residualValue: residualText === '' ? null : residualText,
        expectedUpdatedAt: depreciation.updatedAt,
      });
      setOutcome({ tone: 'success', text: 'Depreciation settings saved.' });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Depreciation settings" noValidate>
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      <Field label="Useful life (years)" hint="Whole years, 1 to 50." error={errors.life}>
        {(control) => (
          <Input
            {...control}
            inputMode="numeric"
            value={life}
            onChange={(event) => setLife(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field
        label={`Residual value (${currency})`}
        hint="Not more than the purchase cost. Leave empty for none."
        error={errors.residual}
      >
        {(control) => (
          <Input
            {...control}
            inputMode="decimal"
            value={residual}
            onChange={(event) => setResidual(event.currentTarget.value)}
          />
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Save depreciation
        </Button>
      </FormActions>
    </Form>
  );
}
