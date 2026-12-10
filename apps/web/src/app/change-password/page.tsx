import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Alert, CenteredPanel, Heading, Stack, Text, TextLink } from '@/design-system';
import { ChangePasswordForm } from '@/features/auth/change-password-form';
import { SessionRefresher } from '@/features/auth/session-refresher';
import { loadCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Change password · IT Asset Management Register' };

export default async function ChangePasswordPage(): Promise<ReactNode> {
  const session = await loadCurrentUser();
  if (!session.ok) {
    if (session.error.status === 401) return <SessionRefresher />;
    throw session.error;
  }
  const isRequired = session.data.mustChangePassword;
  return (
    <CenteredPanel>
      <Stack gap="lg">
        <Stack gap="sm">
          <Heading>Change password</Heading>
          <Text muted>Signed in as {session.data.email}.</Text>
        </Stack>
        {isRequired ? (
          <Alert tone="warning" title="A new password is required">
            Your password was set by an administrator. Choose your own before continuing.
          </Alert>
        ) : null}
        <ChangePasswordForm />
        {isRequired ? null : <TextLink href="/profile">Back to my profile</TextLink>}
      </Stack>
    </CenteredPanel>
  );
}
