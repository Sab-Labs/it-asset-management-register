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
  Inline,
  Input,
  Select,
  Stack,
  Textarea,
} from '@/design-system';
import { CONDITION_LABELS } from '@/features/assets/asset-format';
import type { SelectOption } from '@/features/master-data/form-spec';
import { describeError } from '@/lib/api-error';
import type { AssetCondition, MaintenanceStatus } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { isOpenMaintenance } from './maintenance-format';

const COST_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
const CONDITIONS: readonly AssetCondition[] = ['new', 'good', 'fair', 'damaged'];

export interface MaintenanceActionsProps {
  readonly requestId: string;
  readonly status: MaintenanceStatus;
  /** What the caller's permissions and part in the ticket allow; the server checks again. */
  readonly canAssign: boolean;
  readonly canWork: boolean;
  readonly canCancel: boolean;
  readonly technicians: readonly SelectOption[];
  /** Today in the organization's time zone, the latest completion date allowed. */
  readonly today: string;
}

type Panel = 'assign' | 'complete' | 'cancel';

/** The workflow a maintenance request offers in its current state (BR-29). */
export function MaintenanceActions({
  requestId,
  status,
  canAssign,
  canWork,
  canCancel,
  technicians,
  today,
}: MaintenanceActionsProps): ReactNode {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>();
  const [outcome, setOutcome] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const [technician, setTechnician] = useState('');
  const [reason, setReason] = useState('');
  const [completionDate, setCompletionDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [cost, setCost] = useState('');
  const [provider, setProvider] = useState('');
  const [condition, setCondition] = useState('');
  const [fieldError, setFieldError] = useState<string>();

  const open = isOpenMaintenance(status);
  const offerAssign = canAssign && open;
  const offerStart = canWork && status === 'assigned';
  const offerPause = canWork && status === 'in_progress';
  const offerResume = canWork && status === 'pending_parts';
  const offerComplete = canWork && status === 'in_progress';
  const offerCancel = canCancel && open;
  if (
    !offerAssign &&
    !offerStart &&
    !offerPause &&
    !offerResume &&
    !offerComplete &&
    !offerCancel
  ) {
    return null;
  }

  function choose(next: Panel): void {
    setPanel(next);
    setFieldError(undefined);
  }

  async function send(action: string, body: Record<string, unknown> = {}): Promise<void> {
    if (isBusy) return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      await apiRequest('POST', `/maintenance-requests/${requestId}/${action}`, body);
      setPanel(undefined);
      router.refresh();
    } catch (caught: unknown) {
      setOutcome(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  function onAssign(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (technician === '') {
      setFieldError('Choose a technician.');
      return;
    }
    void send('assign', { technicianId: technician });
  }

  function onCancel(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed === '') {
      setFieldError('Enter a reason.');
      return;
    }
    void send('cancel', { reason: trimmed });
  }

  function onComplete(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmedNotes = notes.trim();
    const trimmedCost = cost.trim();
    if (trimmedNotes === '') {
      setFieldError('Describe what was done.');
      return;
    }
    if (trimmedCost !== '' && !COST_PATTERN.test(trimmedCost)) {
      setFieldError('Enter the cost as an amount such as 120.50.');
      return;
    }
    const trimmedProvider = provider.trim();
    void send('complete', {
      completionDate,
      resolutionNotes: trimmedNotes,
      ...(trimmedCost === '' ? {} : { repairCost: trimmedCost }),
      ...(trimmedProvider === '' ? {} : { serviceProvider: trimmedProvider }),
      ...(condition === '' ? {} : { condition }),
    });
  }

  return (
    <Stack>
      {outcome === undefined ? null : <Alert tone="danger">{outcome}</Alert>}
      <Inline>
        {offerStart ? (
          <Button isBusy={isBusy} onClick={() => void send('start')}>
            Start work
          </Button>
        ) : null}
        {offerPause ? (
          <Button variant="secondary" isBusy={isBusy} onClick={() => void send('pause')}>
            Wait for parts
          </Button>
        ) : null}
        {offerResume ? (
          <Button isBusy={isBusy} onClick={() => void send('resume')}>
            Resume work
          </Button>
        ) : null}
        {offerComplete ? <Button onClick={() => choose('complete')}>Complete</Button> : null}
        {offerAssign ? (
          <Button variant="secondary" onClick={() => choose('assign')}>
            {status === 'open' ? 'Assign' : 'Reassign'}
          </Button>
        ) : null}
        {offerCancel ? (
          <Button variant="secondary" onClick={() => choose('cancel')}>
            Cancel request
          </Button>
        ) : null}
      </Inline>
      {panel === 'assign' ? (
        <Form onSubmit={onAssign} aria-label="Assign technician" noValidate>
          <Field label="Technician" error={fieldError}>
            {(control) => (
              <Select
                {...control}
                value={technician}
                onChange={(event) => setTechnician(event.currentTarget.value)}
              >
                <option value="">Choose a technician</option>
                {technicians.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <FormActions>
            <Button type="submit" isBusy={isBusy}>
              Confirm assignment
            </Button>
          </FormActions>
        </Form>
      ) : null}
      {panel === 'cancel' ? (
        <Form onSubmit={onCancel} aria-label="Cancel request" noValidate>
          <Field label="Reason" hint="Kept on the request." error={fieldError}>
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
              Confirm cancellation
            </Button>
          </FormActions>
        </Form>
      ) : null}
      {panel === 'complete' ? (
        <Form onSubmit={onComplete} aria-label="Complete request" noValidate>
          {fieldError === undefined ? null : <Alert tone="danger">{fieldError}</Alert>}
          <Field label="Completion date">
            {(control) => (
              <Input
                {...control}
                type="date"
                max={today}
                required
                value={completionDate}
                onChange={(event) => setCompletionDate(event.currentTarget.value)}
              />
            )}
          </Field>
          <Field label="Resolution notes">
            {(control) => (
              <Textarea
                {...control}
                maxLength={2000}
                value={notes}
                onChange={(event) => setNotes(event.currentTarget.value)}
              />
            )}
          </Field>
          <Field label="Repair cost" hint="Optional, such as 120.50.">
            {(control) => (
              <Input
                {...control}
                inputMode="decimal"
                value={cost}
                onChange={(event) => setCost(event.currentTarget.value)}
              />
            )}
          </Field>
          <Field label="Service provider" hint="Optional.">
            {(control) => (
              <Input
                {...control}
                maxLength={200}
                value={provider}
                onChange={(event) => setProvider(event.currentTarget.value)}
              />
            )}
          </Field>
          <Field label="Condition after repair" hint="Optional.">
            {(control) => (
              <Select
                {...control}
                value={condition}
                onChange={(event) => setCondition(event.currentTarget.value)}
              >
                <option value="">Unchanged</option>
                {CONDITIONS.map((value) => (
                  <option key={value} value={value}>
                    {CONDITION_LABELS[value]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <FormActions>
            <Button type="submit" isBusy={isBusy}>
              Confirm completion
            </Button>
          </FormActions>
        </Form>
      ) : null}
    </Stack>
  );
}
