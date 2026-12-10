'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Card, ConfirmDialog, Stack } from '@/design-system';
import { describeError } from '@/lib/api-error';
import { apiRequest } from '@/lib/client-api';

export interface RecordStatusPanelProps {
  /** The record's API path, e.g. `/departments/<id>`. */
  readonly apiPath: string;
  readonly recordLabel: string;
  readonly isActive: boolean;
  readonly expectedUpdatedAt: string;
  /** Explains what deactivation means for this kind of record. */
  readonly deactivateNote: string;
}

/** Activates or deactivates a master-data record after confirmation. Nothing is ever deleted. */
export function RecordStatusPanel({
  apiPath,
  recordLabel,
  isActive,
  expectedUpdatedAt,
  deactivateNote,
}: RecordStatusPanelProps): ReactNode {
  const router = useRouter();
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);
  const next = !isActive;

  async function change(): Promise<void> {
    setIsBusy(true);
    setOutcome(undefined);
    try {
      await apiRequest('PATCH', `${apiPath}/status`, { isActive: next, expectedUpdatedAt });
      setOutcome({ tone: 'success', text: next ? 'Activated.' : 'Deactivated.' });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Card
      title="Status"
      description={isActive ? deactivateNote : 'Inactive. It cannot be chosen for new records.'}
    >
      <Stack gap="sm">
        {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
        <div>
          <ConfirmDialog
            triggerLabel={next ? 'Activate' : 'Deactivate'}
            triggerVariant={next ? 'secondary' : 'danger'}
            title={next ? `Activate ${recordLabel}?` : `Deactivate ${recordLabel}?`}
            description={next ? 'It can be chosen again for new records.' : deactivateNote}
            confirmLabel={next ? 'Activate' : 'Deactivate'}
            confirmVariant={next ? 'primary' : 'danger'}
            isBusy={isBusy}
            onConfirm={() => void change()}
          />
        </div>
      </Stack>
    </Card>
  );
}
