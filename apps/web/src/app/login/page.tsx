import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CenteredPanel, Heading, Stack, Text } from '@/design-system';
import { LoginForm } from '@/features/auth/login-form';
import { safeReturnPath } from '@/lib/navigation';

export const metadata: Metadata = { title: 'Sign in · IT Asset Management Register' };

interface LoginPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoginPage({ searchParams }: LoginPageProps): Promise<ReactNode> {
  const { next } = await searchParams;
  return (
    <CenteredPanel>
      <Stack gap="lg">
        <Stack gap="sm">
          <Heading>IT Asset Management Register</Heading>
          <Text muted>Sign in with your work account.</Text>
        </Stack>
        <LoginForm returnTo={safeReturnPath(typeof next === 'string' ? next : undefined)} />
      </Stack>
    </CenteredPanel>
  );
}
