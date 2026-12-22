'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Alert,
  Button,
  Columns,
  Field,
  Form,
  FormActions,
  Input,
  Select,
  Textarea,
} from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { SoftwareLicense } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { LICENCE_TYPE_LABELS } from './licence-format';

const COST_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
const MAX_SEATS = 100_000;

interface Values {
  name: string;
  publisher: string;
  vendor: string;
  type: string;
  totalSeats: string;
  startDate: string;
  expiryDate: string;
  cost: string;
  invoiceNumber: string;
  keyReference: string;
  notes: string;
}

type Errors = Partial<Record<keyof Values, string>>;

export interface LicenceFormProps {
  /** Present when editing: every field is sent again, with the copy's updatedAt. */
  readonly licence?: SoftwareLicense;
}

function initial(licence: SoftwareLicense | undefined): Values {
  return {
    name: licence?.name ?? '',
    publisher: licence?.publisher ?? '',
    vendor: licence?.vendor ?? '',
    type: licence?.type ?? 'subscription',
    totalSeats: licence === undefined ? '' : String(licence.totalSeats),
    startDate: licence?.startDate ?? '',
    expiryDate: licence?.expiryDate ?? '',
    cost: licence?.cost ?? '',
    invoiceNumber: licence?.invoiceNumber ?? '',
    keyReference: licence?.keyReference ?? '',
    notes: licence?.notes ?? '',
  };
}

const isPerpetual = (values: Values): boolean => values.type === 'perpetual';

/** Checks the browser can make; the server checks every rule again. */
function check(values: Values): Errors {
  const errors: Errors = {};
  if (values.name.trim() === '') errors.name = 'Enter the licence name.';
  const seats = values.totalSeats.trim();
  if (!/^\d{1,6}$/.test(seats) || Number(seats) < 1 || Number(seats) > MAX_SEATS) {
    errors.totalSeats = 'Enter a whole number from 1 to 100,000.';
  }
  if (!isPerpetual(values)) {
    if (values.expiryDate === '') {
      errors.expiryDate = 'Enter the date the subscription ends.';
    } else if (values.startDate !== '' && values.expiryDate < values.startDate) {
      errors.expiryDate = 'The licence cannot expire before it starts.';
    }
  }
  const cost = values.cost.trim();
  if (cost !== '' && !COST_PATTERN.test(cost)) {
    errors.cost = 'Enter an amount such as 1250.00, with at most 2 decimals.';
  }
  return errors;
}

function toBody(values: Values): Record<string, string | number | null> {
  const optional = (value: string): string | null => (value.trim() === '' ? null : value.trim());
  return {
    name: values.name.trim(),
    publisher: optional(values.publisher),
    vendor: optional(values.vendor),
    type: values.type,
    totalSeats: Number(values.totalSeats),
    startDate: optional(values.startDate),
    expiryDate: isPerpetual(values) ? null : optional(values.expiryDate),
    cost: optional(values.cost),
    invoiceNumber: optional(values.invoiceNumber),
    keyReference: optional(values.keyReference),
    notes: optional(values.notes),
  };
}

/** Adds a software licence, or replaces the details of one (LIC-1). */
export function LicenceForm({ licence }: LicenceFormProps): ReactNode {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => initial(licence));
  const [errors, setErrors] = useState<Errors>({});
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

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
    try {
      if (licence === undefined) {
        const created = await apiRequest<{ id: string }>(
          'POST',
          '/software-licenses',
          toBody(values),
        );
        router.push(`/assets/licences/${created.id}`);
      } else {
        await apiRequest('PATCH', `/software-licenses/${licence.id}`, {
          ...toBody(values),
          expectedUpdatedAt: licence.updatedAt,
        });
        router.refresh();
      }
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  function textField(
    key: 'publisher' | 'vendor' | 'invoiceNumber' | 'keyReference',
    label: string,
    maxLength: number,
    hint = 'Optional.',
  ): ReactNode {
    return (
      <Field label={label} hint={hint}>
        {(control) => (
          <Input
            {...control}
            maxLength={maxLength}
            value={values[key]}
            onChange={(event) => set(key, event.currentTarget.value)}
          />
        )}
      </Field>
    );
  }

  const label = licence === undefined ? 'Add licence' : 'Edit licence';
  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label={label} noValidate>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Field label="Name" error={errors.name}>
        {(control) => (
          <Input
            {...control}
            maxLength={200}
            value={values.name}
            onChange={(event) => set('name', event.currentTarget.value)}
          />
        )}
      </Field>
      <Columns>
        {textField('publisher', 'Publisher', 100)}
        {textField('vendor', 'Vendor', 200)}
        <Field label="Type">
          {(control) => (
            <Select
              {...control}
              value={values.type}
              onChange={(event) => set('type', event.currentTarget.value)}
            >
              {Object.entries(LICENCE_TYPE_LABELS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Total seats" error={errors.totalSeats}>
          {(control) => (
            <Input
              {...control}
              inputMode="numeric"
              value={values.totalSeats}
              onChange={(event) => set('totalSeats', event.currentTarget.value)}
            />
          )}
        </Field>
        <Field label="Start date" hint="Optional.">
          {(control) => (
            <Input
              {...control}
              type="date"
              value={values.startDate}
              onChange={(event) => set('startDate', event.currentTarget.value)}
            />
          )}
        </Field>
        {isPerpetual(values) ? null : (
          <Field label="Expiry date" error={errors.expiryDate}>
            {(control) => (
              <Input
                {...control}
                type="date"
                value={values.expiryDate}
                onChange={(event) => set('expiryDate', event.currentTarget.value)}
              />
            )}
          </Field>
        )}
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
        {textField('invoiceNumber', 'Invoice number', 100)}
      </Columns>
      {textField(
        'keyReference',
        'Licence key location',
        200,
        "Say where the key is kept. Don't enter the key itself.",
      )}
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
          {licence === undefined ? 'Add licence' : 'Save licence'}
        </Button>
      </FormActions>
    </Form>
  );
}
