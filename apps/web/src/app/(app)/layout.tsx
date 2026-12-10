import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from '@/design-system';
import { SessionRefresher } from '@/features/auth/session-refresher';
import { SignOutButton } from '@/features/auth/sign-out-button';
import { visibleNavItems } from '@/lib/navigation';
import { loadCurrentUser } from '@/lib/session';

export default async function SignedInLayout({
  children,
}: {
  readonly children: ReactNode;
}): Promise<ReactNode> {
  const session = await loadCurrentUser();
  if (!session.ok) {
    if (session.error.status === 401) return <SessionRefresher />;
    throw session.error;
  }
  const user = session.data;
  if (user.mustChangePassword) redirect('/change-password');

  return (
    <AppShell
      appName="IT Asset Register"
      links={visibleNavItems(user.permissions).map(({ href, label }) => ({ href, label }))}
      userLabel={user.employee?.fullName ?? user.email}
      userDetail={user.roles.map((role) => role.name).join(', ')}
      footer={<SignOutButton />}
    >
      {children}
    </AppShell>
  );
}
