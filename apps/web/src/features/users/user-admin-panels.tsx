'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  Field,
  Form,
  FormActions,
  Input,
  Stack,
  Text,
} from '@/design-system';
import { generateTemporaryPassword } from '@/features/auth/password-rules';
import { describeError } from '@/lib/api-error';
import type { Role, User } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { RoleCheckboxes } from './role-checkboxes';

type Outcome = { readonly tone: 'success' | 'danger'; readonly text: string } | undefined;

function OutcomeAlert({ outcome }: { readonly outcome: Outcome }): ReactNode {
  return outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>;
}

/** Runs one change against the API, then reloads the page data so `updatedAt` stays current. */
function useAction(): {
  readonly isBusy: boolean;
  readonly outcome: Outcome;
  readonly run: (action: () => Promise<unknown>, success: string) => Promise<void>;
} {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  async function run(action: () => Promise<unknown>, success: string): Promise<void> {
    setIsBusy(true);
    setOutcome(undefined);
    try {
      await action();
      setOutcome({ tone: 'success', text: success });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }
  return { isBusy, outcome, run };
}

export function EditEmailPanel({ user }: { readonly user: User }): ReactNode {
  const [email, setEmail] = useState(user.email);
  const { isBusy, outcome, run } = useAction();
  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void run(
      () => apiRequest('PATCH', `/users/${user.id}`, { email, expectedUpdatedAt: user.updatedAt }),
      'Email saved.',
    );
  }
  return (
    <Card title="Sign-in email">
      <Form onSubmit={onSubmit} aria-label="Edit email">
        <OutcomeAlert outcome={outcome} />
        <Field label="Email">
          {(control) => (
            <Input
              {...control}
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
            />
          )}
        </Field>
        <FormActions>
          <Button type="submit" isBusy={isBusy} disabled={email === user.email}>
            Save email
          </Button>
        </FormActions>
      </Form>
    </Card>
  );
}

export function RolesPanel({
  user,
  roles,
  isSelf,
}: {
  readonly user: User;
  readonly roles: readonly Role[];
  readonly isSelf: boolean;
}): ReactNode {
  const current = user.roles.map((role) => role.code);
  const [selected, setSelected] = useState<readonly string[]>(current);
  const { isBusy, outcome, run } = useAction();
  const isUnchanged =
    selected.length === current.length && selected.every((code) => current.includes(code));
  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void run(
      () =>
        apiRequest('PUT', `/users/${user.id}/roles`, {
          roleCodes: selected,
          expectedUpdatedAt: user.updatedAt,
        }),
      'Roles saved. The user’s sessions have ended; they sign in again with the new access.',
    );
  }
  return (
    <Card title="Roles">
      <Form onSubmit={onSubmit} aria-label="Edit roles">
        <OutcomeAlert outcome={outcome} />
        {isSelf ? <Text muted>You cannot change your own roles.</Text> : null}
        <RoleCheckboxes
          roles={roles}
          selected={selected}
          onChange={setSelected}
          disabled={isSelf}
        />
        <FormActions>
          <Button
            type="submit"
            isBusy={isBusy}
            disabled={isSelf || isUnchanged || selected.length === 0}
          >
            Save roles
          </Button>
        </FormActions>
      </Form>
    </Card>
  );
}

export function StatusPanel({
  user,
  isSelf,
}: {
  readonly user: User;
  readonly isSelf: boolean;
}): ReactNode {
  const { isBusy, outcome, run } = useAction();
  const next = !user.isActive;
  return (
    <Card
      title="Account status"
      description={
        user.isActive
          ? 'Deactivating ends the user’s sessions at once. Their history is kept.'
          : 'This account cannot sign in.'
      }
    >
      <Stack gap="sm">
        <OutcomeAlert outcome={outcome} />
        {isSelf ? (
          <Text muted>You cannot change the status of your own account.</Text>
        ) : (
          <div>
            <ConfirmDialog
              triggerLabel={next ? 'Activate user' : 'Deactivate user'}
              triggerVariant={next ? 'secondary' : 'danger'}
              title={next ? 'Activate this user?' : 'Deactivate this user?'}
              description={
                next
                  ? `${user.email} will be able to sign in again.`
                  : `${user.email} will be signed out and unable to sign in.`
              }
              confirmLabel={next ? 'Activate' : 'Deactivate'}
              confirmVariant={next ? 'primary' : 'danger'}
              isBusy={isBusy}
              onConfirm={() =>
                void run(
                  () =>
                    apiRequest('PATCH', `/users/${user.id}/status`, {
                      isActive: next,
                      expectedUpdatedAt: user.updatedAt,
                    }),
                  next ? 'User activated.' : 'User deactivated.',
                )
              }
            />
          </div>
        )}
      </Stack>
    </Card>
  );
}

export function ResetPasswordPanel({ user }: { readonly user: User }): ReactNode {
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const { isBusy, outcome, run } = useAction();
  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void run(
      () => apiRequest('POST', `/users/${user.id}/reset-password`, { temporaryPassword }),
      'Password reset. Give the temporary password to the user directly; it expires in 72 hours.',
    );
  }
  return (
    <Card
      title="Reset password"
      description="Sets a temporary password, ends the user’s sessions and forces a change at next sign-in."
    >
      <Form onSubmit={onSubmit} aria-label="Reset password">
        <OutcomeAlert outcome={outcome} />
        <Field label="Temporary password">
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
        <FormActions>
          <Button
            variant="secondary"
            onClick={() => setTemporaryPassword(generateTemporaryPassword())}
          >
            Generate
          </Button>
          <Button type="submit" variant="danger" isBusy={isBusy}>
            Reset password
          </Button>
        </FormActions>
      </Form>
    </Card>
  );
}
