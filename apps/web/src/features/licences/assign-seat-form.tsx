'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Select, Text } from '@/design-system';
import type { SelectOption } from '@/features/master-data/form-spec';
import { describeError } from '@/lib/api-error';
import { apiRequest } from '@/lib/client-api';

export interface AssignSeatFormProps {
  readonly licenceId: string;
  readonly employees: readonly SelectOption[];
}

/** Gives an employee a seat (LIC-2); the server checks every rule. */
export function AssignSeatForm({ licenceId, employees }: AssignSeatFormProps): ReactNode {
  const router = useRouter();
  const [employeeId, setEmployeeId] = useState('');
  const [error, setError] = useState<string>();
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  if (employees.length === 0) {
    return <Text muted>There are no active employees to assign a seat to.</Text>;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    if (employeeId === '') {
      setError('Choose an employee.');
      return;
    }
    setError(undefined);
    setOutcome(undefined);
    setIsBusy(true);
    try {
      await apiRequest('POST', `/software-licenses/${licenceId}/seats`, { employeeId });
      setEmployeeId('');
      router.refresh();
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Assign seat" noValidate>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Field label="Employee" error={error}>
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
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Assign seat
        </Button>
      </FormActions>
    </Form>
  );
}
