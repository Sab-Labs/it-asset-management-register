'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Alert,
  Button,
  ButtonLink,
  Field,
  Form,
  FormActions,
  Input,
  Select,
  Textarea,
} from '@/design-system';
import type { FieldControlProps } from '@/design-system';
import { describeError } from '@/lib/api-error';
import { apiRequest } from '@/lib/client-api';
import { buildBody } from './form-spec';
import type { FieldSpec, FormMode, FormValues } from './form-spec';

export interface ResourceFormProps {
  readonly fields: readonly FieldSpec[];
  readonly initial: FormValues;
  readonly mode: FormMode;
  /** API path: the collection for create, the record for update, e.g. `/departments/<id>`. */
  readonly apiPath: string;
  /** Where the records live in the web app, e.g. `/departments`. */
  readonly basePath: string;
  readonly expectedUpdatedAt?: string;
  /** Extra body fields owned by a child editor, such as custom field definitions. */
  readonly extraBody?: Readonly<Record<string, unknown>>;
  readonly submitLabel: string;
  readonly children?: ReactNode;
}

export function ResourceForm({
  fields,
  initial,
  mode,
  apiPath,
  basePath,
  expectedUpdatedAt,
  extraBody = {},
  submitLabel,
  children,
}: ResourceFormProps): ReactNode {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(initial);
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);

  function set(name: string, value: string): void {
    setValues((current) => ({ ...current, [name]: value }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setIsBusy(true);
    setOutcome(undefined);
    const body = {
      ...buildBody(fields, values, mode),
      ...extraBody,
      ...(mode === 'update' ? { expectedUpdatedAt } : {}),
    };
    try {
      if (mode === 'create') {
        const created = await apiRequest<{ readonly id: string }>('POST', apiPath, body);
        router.push(`${basePath}/${created.id}?created=1`);
        return;
      }
      await apiRequest('PATCH', apiPath, body);
      setOutcome({ tone: 'success', text: 'Changes saved.' });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  function renderControl(field: FieldSpec, control: FieldControlProps): ReactNode {
    const value = values[field.name] ?? '';
    const common = {
      ...control,
      name: field.name,
      required: field.required === true,
      value,
    };
    if (field.kind === 'textarea') {
      return (
        <Textarea
          {...common}
          maxLength={field.maxLength}
          onChange={(event) => set(field.name, event.currentTarget.value)}
        />
      );
    }
    if (field.kind === 'select') {
      return (
        <Select {...common} onChange={(event) => set(field.name, event.currentTarget.value)}>
          {field.required === true ? null : <option value="">None</option>}
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      );
    }
    return (
      <Input
        {...common}
        type={field.kind}
        maxLength={field.maxLength}
        autoComplete="off"
        onChange={(event) =>
          set(
            field.name,
            field.upperCase === true
              ? event.currentTarget.value.toUpperCase()
              : event.currentTarget.value,
          )
        }
      />
    );
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label={submitLabel}>
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      {fields
        .filter((field) => !(field.createOnly === true && mode === 'update'))
        .map((field) => (
          <Field key={field.name} label={field.label} hint={field.hint}>
            {(control) => renderControl(field, control)}
          </Field>
        ))}
      {children}
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          {submitLabel}
        </Button>
        {mode === 'create' ? <ButtonLink href={basePath}>Cancel</ButtonLink> : null}
      </FormActions>
    </Form>
  );
}
