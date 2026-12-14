'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Input, Select, Textarea } from '@/design-system';
import type { SelectOption } from '@/features/master-data/form-spec';
import { describeError } from '@/lib/api-error';
import type { TransferKind } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { TRANSFER_KIND_LABELS } from './transfer-format';

const TARGET_FIELDS: Readonly<
  Record<TransferKind, { field: string; label: string; prompt: string }>
> = {
  employee: { field: 'toEmployeeId', label: 'Receiving employee', prompt: 'Choose an employee' },
  department: { field: 'toDepartmentId', label: 'New department', prompt: 'Choose a department' },
  location: { field: 'toLocationId', label: 'New location', prompt: 'Choose a location' },
};

export interface TransferFormProps {
  readonly assetId: string;
  /** The kinds this asset allows: a held asset moves employees or locations (TRF-1). */
  readonly kinds: readonly TransferKind[];
  readonly options: Readonly<Record<TransferKind, readonly SelectOption[]>>;
  /** Today in the organization's time zone, the latest date allowed. */
  readonly today: string;
}

/** REQ Module 8; the server checks every rule again. */
export function TransferForm({ assetId, kinds, options, today }: TransferFormProps): ReactNode {
  const router = useRouter();
  const [kind, setKind] = useState<TransferKind>(kinds[0] ?? 'location');
  const [target, setTarget] = useState('');
  const [transferDate, setTransferDate] = useState(today);
  const [reason, setReason] = useState('');
  const [targetError, setTargetError] = useState<string>();
  const [reasonError, setReasonError] = useState<string>();
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const spec = TARGET_FIELDS[kind];

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    const trimmed = reason.trim();
    setTargetError(target === '' ? `${spec.prompt}.` : undefined);
    setReasonError(trimmed === '' ? 'Enter a reason.' : undefined);
    if (target === '' || trimmed === '') return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      const created = await apiRequest<{ id: string }>('POST', '/transfers', {
        assetId,
        kind,
        [spec.field]: target,
        transferDate,
        reason: trimmed,
      });
      router.push(`/transfers/${created.id}`);
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Transfer asset" noValidate>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Field label="Transfer">
        {(control) => (
          <Select
            {...control}
            value={kind}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const match = kinds.find((candidate) => candidate === value);
              if (match !== undefined) {
                setKind(match);
                setTarget('');
                setTargetError(undefined);
              }
            }}
          >
            {kinds.map((value) => (
              <option key={value} value={value}>
                {TRANSFER_KIND_LABELS[value]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={spec.label} error={targetError}>
        {(control) => (
          <Select
            {...control}
            value={target}
            onChange={(event) => setTarget(event.currentTarget.value)}
          >
            <option value="">{spec.prompt}</option>
            {options[kind].map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Transfer date">
        {(control) => (
          <Input
            {...control}
            type="date"
            max={today}
            required
            value={transferDate}
            onChange={(event) => setTransferDate(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Reason" hint="Kept on the transfer record." error={reasonError}>
        {(control) => (
          <Textarea
            {...control}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
          />
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Transfer
        </Button>
      </FormActions>
    </Form>
  );
}
