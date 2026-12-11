import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/design-system';
import { SettingsForm } from '@/features/settings/settings-form';
import { SettingsSummary } from '@/features/settings/settings-summary';
import { AccessDenied } from '@/features/shared/access-denied';
import type { OrganizationSettings } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Settings · IT Asset Management Register' };

export default async function SettingsPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  const settings = pageData(await serverGet<OrganizationSettings>('/settings'));
  if (settings === null) return <AccessDenied />;
  // The link is shown only to administrators; anyone else who opens the page sees the values.
  const canManage = hasAnyPermission(user.permissions, ['admin.settings.manage']);

  return (
    <>
      <PageHeader title="Organization settings" description="Applies to the whole organization." />
      <Card title="Settings">
        {canManage ? (
          <SettingsForm key={settings.updatedAt} settings={settings} />
        ) : (
          <SettingsSummary settings={settings} />
        )}
      </Card>
    </>
  );
}
