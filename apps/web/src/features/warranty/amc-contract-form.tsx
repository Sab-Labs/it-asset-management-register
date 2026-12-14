'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Input, Textarea } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { AmcContract } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

const COST_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

interface Values {
  vendor: string;
  contractReference: string;
  startDate: string;
  endDate: string;
  cost: string;
  notes: string;
}

type Errors = Partial<Record<keyof Values, string>>;

export interface AmcContractFormProps {
  readonly assetId: string;
  /** Present when editing: every field is sent again, with the copy's updatedAt. */
  readonly contract?: AmcContract;
}

function initial(contract: AmcContract | undefined): Values {
  return {
    vendor: contract?.vendor ?? '',
    contractReference: contract?.contractReference ?? '',
    startDate: contract?.startDate ?? '',
    endDate: contract?.endDate ?? '',
    cost: contract?.cost ?? '',
    notes: contract?.notes ?? '',
  };
}

/** Checks the browser can make; the server checks every rule again, including overlaps. */
function check(values: Values): Errors {
  const errors: Errors = {};
  if (values.vendor.trim() === '') errors.vendor = 'Enter the vendor.';
  if (values.contractReference.trim() === '') errors.contractReference = 'Enter the reference.';
  if (values.startDate === '') errors.startDate = 'Enter the start date.';
  if (values.endDate === '') errors.endDate = 'Enter the end date.';
  else if (values.startDate !== '' && values.endDate < values.startDate) {
    errors.endDate = 'The contract cannot end before it starts.';
  }
  const cost = values.cost.trim();
  if (cost !== '' && !COST_PATTERN.test(cost)) {
    errors.cost = 'Enter an amount such as 1250.00, with at most 2 decimals.';
  }
  return errors;
}

/** REQ Module 9: records or replaces one AMC contract; history is never deleted (WAR-1). */
export function AmcContractForm({ assetId, contract }: AmcContractFormProps): ReactNode {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => initial(contract));
  const [errors, setErrors] = useState<Errors>({});
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const isEdit = contract !== undefined;
  const label = isEdit ? `Edit contract ${contract.contractReference}` : 'Add AMC contract';

  function set(key: keyof Values, value: string): void {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    const found = check(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setOutcome(undefined);
    setIsBusy(true);
    const cost = values.cost.trim();
    const notes = values.notes.trim();
    const body = {
      vendor: values.vendor.trim(),
      contractReference: values.contractReference.trim(),
      startDate: values.startDate,
      endDate: values.endDate,
      cost: cost === '' ? null : cost,
      notes: notes === '' ? null : notes,
    };
    try {
      if (isEdit) {
        await apiRequest('PATCH', `/assets/${assetId}/amc-contracts/${contract.id}`, {
          ...body,
          expectedUpdatedAt: contract.updatedAt,
        });
      } else {
        await apiRequest('POST', `/assets/${assetId}/amc-contracts`, body);
        setValues(initial(undefined));
      }
      router.refresh();
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label={label} noValidate>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Field label="Vendor" error={errors.vendor}>
        {(control) => (
          <Input
            {...control}
            maxLength={200}
            value={values.vendor}
            onChange={(event) => set('vendor', event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Contract reference" error={errors.contractReference}>
        {(control) => (
          <Input
            {...control}
            maxLength={100}
            value={values.contractReference}
            onChange={(event) => set('contractReference', event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Start date" error={errors.startDate}>
        {(control) => (
          <Input
            {...control}
            type="date"
            value={values.startDate}
            onChange={(event) => set('startDate', event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="End date" error={errors.endDate}>
        {(control) => (
          <Input
            {...control}
            type="date"
            value={values.endDate}
            onChange={(event) => set('endDate', event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Cost" hint="Optional. For example 1250.00." error={errors.cost}>
        {(control) => (
          <Input
            {...control}
            inputMode="decimal"
            value={values.cost}
            onChange={(event) => set('cost', event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Notes" hint="Optional.">
        {(control) => (
          <Textarea
            {...control}
            maxLength={1000}
            value={values.notes}
            onChange={(event) => set('notes', event.currentTarget.value)}
          />
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          {isEdit ? 'Save contract' : 'Add contract'}
        </Button>
      </FormActions>
    </Form>
  );
}
