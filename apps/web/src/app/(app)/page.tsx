import type { ReactNode } from 'react';
import { Card, Columns, PageHeader, Stack, Text, TextLink } from '@/design-system';
import { visibleNavItems } from '@/lib/navigation';
import { requireCurrentUser } from '@/lib/session';

export default async function DashboardPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  const departmentName = user.employee?.departmentName ?? undefined;
  const shortcuts = visibleNavItems(user.permissions).filter(
    (item) => item.href !== '/' && item.href !== '/profile',
  );
  return (
    <>
      <PageHeader
        title={`Welcome, ${user.employee?.fullName ?? user.email}`}
        description="Asset counts, warranty alerts and pending requests arrive with the asset modules."
      />
      <Columns>
        <Card title="Your access" description="What your roles let you work with.">
          <Stack gap="sm">
            <Text>{user.roles.map((role) => role.name).join(', ')}</Text>
            {departmentName === undefined ? null : <Text muted>Department: {departmentName}</Text>}
          </Stack>
        </Card>
        <Card title="Go to">
          <Stack gap="sm">
            {shortcuts.length === 0 ? (
              <Text muted>Nothing else is available to your roles yet.</Text>
            ) : null}
            {shortcuts.map((item) => (
              <TextLink key={item.href} href={item.href}>
                {item.label}
              </TextLink>
            ))}
          </Stack>
        </Card>
      </Columns>
    </>
  );
}
