'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, ButtonLink, Field, Form, FormActions, Input } from '@/design-system';
import { generateTemporaryPassword } from '@/features/auth/password-rules';
import { describeError } from '@/lib/api-error';
import type { Role, User } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { RoleCheckboxes } from './role-checkboxes';

export function CreateUserForm({ roles }: { readonly roles: readonly Role[] }): ReactNode {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [roleCodes, setRoleCodes] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (roleCodes.length === 0) {
      setError('Choose at least one role.');
      return;
    }
    setIsBusy(true);
    setError(undefined);
    try {
      const user = await apiRequest<User>('POST', '/users', {
        email,
        temporaryPassword,
        roleCodes,
      });
      router.push(`/users/${user.id}?created=1`);
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="New user">
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
      <Field label="Email">
        {(control) => (
          <Input
            {...control}
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field
        label="Temporary password"
        hint="Give it to the person directly. It expires after 72 hours and must be changed at first sign-in."
      >
        {(control) => (
          <Input
            {...control}
            type="text"
            required
            minLength={12}
            maxLength={128}
            autoComplete="off"
            spellCheck={false}
            value={temporaryPassword}
            onChange={(event) => setTemporaryPassword(event.currentTarget.value)}
          />
        )}
      </Field>
      <div>
        <Button
          variant="secondary"
          onClick={() => setTemporaryPassword(generateTemporaryPassword())}
        >
          Generate password
        </Button>
      </div>
      <RoleCheckboxes roles={roles} selected={roleCodes} onChange={setRoleCodes} />
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          {isBusy ? 'Creating…' : 'Create user'}
        </Button>
        <ButtonLink href="/users">Cancel</ButtonLink>
      </FormActions>
    </Form>
  );
}
