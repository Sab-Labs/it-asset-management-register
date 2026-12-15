'use client';

import type { ReactNode } from 'react';
import { Field, Input, Select } from '@/design-system';
import type { DisposalMethod } from '@/lib/api-types';
import { DISPOSAL_METHOD_LABELS, DISPOSAL_METHODS } from './retirement-format';

export interface DisposalValues {
  readonly method: DisposalMethod | '';
  readonly date: string;
  readonly value: string;
}

export const EMPTY_DISPOSAL: DisposalValues = { method: '', date: '', value: '' };

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

/** Browser-side checks only; the API checks the same rules again. */
export function disposalValueError(values: DisposalValues): string | undefined {
  const value = values.value.trim();
  return value === '' || MONEY.test(value) ? undefined : 'Enter an amount such as 120.00.';
}

/** The body fields the API expects: empty choices are sent as null. */
export function disposalBody(values: DisposalValues): {
  disposalMethod: DisposalMethod | null;
  disposalDate: string | null;
  disposalValue: string | null;
} {
  const value = values.value.trim();
  return {
    disposalMethod: values.method === '' ? null : values.method,
    disposalDate: values.date === '' ? null : values.date,
    disposalValue: value === '' ? null : value,
  };
}

export interface DisposalFieldsProps {
  readonly values: DisposalValues;
  readonly onChange: (values: DisposalValues) => void;
  readonly valueError: string | undefined;
  readonly today: string;
  readonly currency: string;
}

/** BR-35: how the asset left the organization, when and for how much. */
export function DisposalFields({
  values,
  onChange,
  valueError,
  today,
  currency,
}: DisposalFieldsProps): ReactNode {
  return (
    <>
      <Field label="Disposal method">
        {(control) => (
          <Select
            {...control}
            value={values.method}
            onChange={(event) => {
              const chosen = DISPOSAL_METHODS.find(
                (method) => method === event.currentTarget.value,
              );
              onChange({ ...values, method: chosen ?? '' });
            }}
          >
            <option value="">Not recorded yet</option>
            {DISPOSAL_METHODS.map((method) => (
              <option key={method} value={method}>
                {DISPOSAL_METHOD_LABELS[method]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Disposal date">
        {(control) => (
          <Input
            {...control}
            type="date"
            max={today}
            value={values.date}
            onChange={(event) => onChange({ ...values, date: event.currentTarget.value })}
          />
        )}
      </Field>
      <Field label={`Disposal value (${currency})`} hint="For example 120.00." error={valueError}>
        {(control) => (
          <Input
            {...control}
            inputMode="decimal"
            value={values.value}
            onChange={(event) => onChange({ ...values, value: event.currentTarget.value })}
          />
        )}
      </Field>
    </>
  );
}
