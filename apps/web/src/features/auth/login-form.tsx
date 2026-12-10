'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, Input } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { CurrentUser } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { clearRefreshAttempt } from './session-refresher';

export function LoginForm({ returnTo }: { readonly returnTo: string }): ReactNode {
  const router = useRouter();
  const [error, setError] = useState<string | undefined>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setIsBusy(true);
    setError(undefined);
    try {
      const user = await apiRequest<CurrentUser>(
        'POST',
        '/auth/login',
        { email: String(form.get('email') ?? ''), password: String(form.get('password') ?? '') },
        { retryOnUnauthorized: false },
      );
      clearRefreshAttempt();
      router.replace(user.mustChangePassword ? '/change-password' : returnTo);
      router.refresh();
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Sign in">
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
      <Field label="Email">
        {(control) => (
          <Input
            {...control}
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={254}
          />
        )}
      </Field>
      <Field label="Password">
        {(control) => (
          <Input
            {...control}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
          />
        )}
      </Field>
      <Button type="submit" isBusy={isBusy}>
        {isBusy ? 'Signing in…' : 'Sign in'}
      </Button>
    </Form>
  );
}
