'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Select, Textarea } from '@/design-system';
import type { SelectOption } from '@/features/master-data/form-spec';
import { describeError } from '@/lib/api-error';
import type { MaintenancePriority } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { MAINTENANCE_PRIORITY_LABELS } from './maintenance-format';

const PRIORITIES: readonly MaintenancePriority[] = ['low', 'medium', 'high', 'critical'];

export interface ReportProblemFormProps {
  /** One asset (the asset page), or a choice of the caller's assets (My assets). */
  readonly assetId?: string;
  readonly assets?: readonly SelectOption[];
}

/** REQ Module 10: anyone may report a problem with an asset they hold; the server checks again. */
export function ReportProblemForm({ assetId, assets = [] }: ReportProblemFormProps): ReactNode {
  const router = useRouter();
  const [chosen, setChosen] = useState(assetId ?? '');
  const [issue, setIssue] = useState('');
  const [priority, setPriority] = useState<MaintenancePriority>('medium');
  const [assetError, setAssetError] = useState<string>();
  const [issueError, setIssueError] = useState<string>();
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    const trimmed = issue.trim();
    setAssetError(chosen === '' ? 'Choose an asset.' : undefined);
    setIssueError(trimmed === '' ? 'Describe the problem.' : undefined);
    if (chosen === '' || trimmed === '') return;
    setOutcome(undefined);
    setIsBusy(true);
    try {
      await apiRequest('POST', '/maintenance-requests', {
        assetId: chosen,
        issueDescription: trimmed,
        priority,
      });
      setIssue('');
      setOutcome({ tone: 'success', text: 'Problem reported. IT Support will pick it up.' });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Report a problem" noValidate>
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      {assetId === undefined ? (
        <Field label="Asset" error={assetError}>
          {(control) => (
            <Select
              {...control}
              value={chosen}
              onChange={(event) => setChosen(event.currentTarget.value)}
            >
              <option value="">Choose an asset</option>
              {assets.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : null}
      <Field label="What is wrong?" error={issueError}>
        {(control) => (
          <Textarea
            {...control}
            maxLength={2000}
            value={issue}
            onChange={(event) => setIssue(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Priority">
        {(control) => (
          <Select
            {...control}
            value={priority}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const match = PRIORITIES.find((candidate) => candidate === value);
              if (match !== undefined) setPriority(match);
            }}
          >
            {PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {MAINTENANCE_PRIORITY_LABELS[value]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Report problem
        </Button>
      </FormActions>
    </Form>
  );
}
