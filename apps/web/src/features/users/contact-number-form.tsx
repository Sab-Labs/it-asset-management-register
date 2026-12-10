'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Input } from '@/design-system';
import { describeError } from '@/lib/api-error';
import { apiRequest } from '@/lib/client-api';

export function ContactNumberForm({ current }: { readonly current: string | null }): ReactNode {
  const router = useRouter();
  const [value, setValue] = useState(current ?? '');
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setIsBusy(true);
    setOutcome(undefined);
    const trimmed = value.trim();
    try {
      await apiRequest('PATCH', '/profile', { contactNumber: trimmed === '' ? null : trimmed });
      setOutcome({ tone: 'success', text: 'Contact number saved.' });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Edit contact number">
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      <Field
        label="Contact number"
        hint="Digits, spaces, brackets and dashes; may start with +. Leave empty to remove."
      >
        {(control) => (
          <Input
            {...control}
            type="tel"
            autoComplete="tel"
            maxLength={30}
            value={value}
            onChange={(event) => setValue(event.currentTarget.value)}
          />
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Save
        </Button>
      </FormActions>
    </Form>
  );
}
