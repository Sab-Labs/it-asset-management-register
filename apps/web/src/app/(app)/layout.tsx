import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from '@/design-system';
import { SessionRefresher } from '@/features/auth/session-refresher';
import { SignOutButton } from '@/features/auth/sign-out-button';
import type { Branding, Count, OrganizationSettings } from '@/lib/api-types';
import { accountNavItems, navSections } from '@/lib/navigation';
import type { NavItem } from '@/lib/navigation';
import { serverGet } from '@/lib/server-api';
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
  // A failed count only hides the badge; the page itself still loads (US-60).
  const unread = user.permissions.includes('notifications.read')
    ? await serverGet<Count>('/notifications/unread-count')
    : null;
  const unreadCount = unread?.ok === true ? unread.data.count : 0;
  // Like the count, a failed read only swaps the organization's name for the tagline.
  const settings = user.permissions.includes('settings.read')
    ? await serverGet<OrganizationSettings>('/settings')
    : null;
  const appDetail = settings?.ok === true ? settings.data.name : 'Lifecycle and inventory';
  // Likewise, a failed read only shows the default mark instead of the organization's logo.
  const branding = await serverGet<Branding>('/settings/branding');
  const logoUrl = branding.ok ? branding.data.logo?.url : undefined;
  const toLink = ({ href, label, icon }: NavItem) => ({
    href,
    label,
    icon,
    ...(href === '/notifications' ? { badge: unreadCount } : {}),
  });

  return (
    <AppShell
      appName="IT Asset Register"
      appDetail={appDetail}
      logoUrl={logoUrl}
      sections={navSections(user.permissions).map((section) => ({
        label: section.label,
        links: section.items.map(toLink),
      }))}
      accountLinks={accountNavItems(user.permissions).map(toLink)}
      userLabel={user.employee?.fullName ?? user.email}
      userDetail={user.roles.map((role) => role.name).join(', ')}
      footer={<SignOutButton />}
    >
      {children}
    </AppShell>
  );
}
