import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CenteredPanel, Heading, SplashScreen, Stack, Text } from '@/design-system';
import { LoginForm } from '@/features/auth/login-form';
import type { Branding } from '@/lib/api-types';
import { safeReturnPath } from '@/lib/navigation';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Sign in · IT Asset Management Register' };

interface LoginPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoginPage({ searchParams }: LoginPageProps): Promise<ReactNode> {
  const { next } = await searchParams;
  // Public read; if it fails, sign-in still works and shows the default mark.
  const branding = await serverGet<Branding>('/settings/branding');
  return (
    <CenteredPanel tone="brand" logoUrl={branding.ok ? branding.data.logo?.url : undefined}>
      <SplashScreen />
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
