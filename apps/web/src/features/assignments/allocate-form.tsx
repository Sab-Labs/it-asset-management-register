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
  Input,
  Select,
  Text,
  Textarea,
} from '@/design-system';
import { CONDITION_LABELS } from '@/features/assets/asset-format';
import type { SelectOption } from '@/features/master-data/form-spec';
import { describeError } from '@/lib/api-error';
import type { AssetCondition } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

const CONDITIONS: readonly AssetCondition[] = ['new', 'good', 'fair', 'damaged'];

export interface AllocateFormProps {
  readonly assetId: string;
  readonly employees: readonly SelectOption[];
  /** Today in the organization's time zone, the latest date allowed (ALC-2). */
  readonly today: string;
}

/** REQ Module 6 steps 2 to 5; the server checks every rule again. */
export function AllocateForm({ assetId, employees, today }: AllocateFormProps): ReactNode {
  const router = useRouter();
  const [employeeId, setEmployeeId] = useState('');
  const [allocatedOn, setAllocatedOn] = useState(today);
  const [condition, setCondition] = useState<AssetCondition>('good');
  const [remarks, setRemarks] = useState('');
  const [employeeError, setEmployeeError] = useState<string>();
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  if (employees.length === 0) {
    return <Text muted>There are no active employees to allocate to.</Text>;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    if (employeeId === '') {
      setEmployeeError('Choose an employee.');
      return;
    }
    setEmployeeError(undefined);
    setOutcome(undefined);
    setIsBusy(true);
    const trimmed = remarks.trim();
    try {
      const created = await apiRequest<{ id: string }>('POST', '/assignments', {
        assetId,
        employeeId,
        allocatedOn,
        condition,
        ...(trimmed === '' ? {} : { remarks: trimmed }),
      });
      router.push(`/assignments/${created.id}`);
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Allocate asset" noValidate>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Field label="Employee" error={employeeError}>
        {(control) => (
          <Select
            {...control}
            value={employeeId}
            onChange={(event) => setEmployeeId(event.currentTarget.value)}
          >
            <option value="">Choose an employee</option>
            {employees.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Allocation date">
        {(control) => (
          <Input
            {...control}
            type="date"
            max={today}
            required
            value={allocatedOn}
            onChange={(event) => setAllocatedOn(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Condition" hint="The asset's condition as it is handed over.">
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
      <Field label="Remarks" hint="Optional, for example accessories handed over.">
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
          Allocate
        </Button>
      </FormActions>
    </Form>
  );
}
