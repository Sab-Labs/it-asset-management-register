'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, Input } from '@/design-system';
import { describeError } from '@/lib/api-error';
import { apiRequest } from '@/lib/client-api';
import { checkNewPassword } from './password-rules';

export function ChangePasswordForm(): ReactNode {
  const router = useRouter();
  const [error, setError] = useState<string | undefined>();
  const [mismatch, setMismatch] = useState<string | undefined>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const currentPassword = String(form.get('currentPassword') ?? '');
    const newPassword = String(form.get('newPassword') ?? '');
    const problem = checkNewPassword(newPassword, String(form.get('confirmPassword') ?? ''));
    setMismatch(problem);
    setError(undefined);
    if (problem !== undefined) return;
    setIsBusy(true);
    try {
      await apiRequest('POST', '/auth/change-password', { currentPassword, newPassword });
      router.replace('/');
      router.refresh();
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Change password">
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
      <Field label="Current password">
        {(control) => (
          <Input
            {...control}
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
          />
        )}
      </Field>
      <Field label="New password" hint="12 to 128 characters. Avoid common passwords.">
        {(control) => (
          <Input
            {...control}
            name="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
          />
        )}
      </Field>
      <Field label="Confirm new password" error={mismatch}>
        {(control) => (
          <Input
            {...control}
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            maxLength={128}
          />
        )}
      </Field>
      <Button type="submit" isBusy={isBusy}>
        {isBusy ? 'Saving…' : 'Change password'}
      </Button>
    </Form>
  );
}
