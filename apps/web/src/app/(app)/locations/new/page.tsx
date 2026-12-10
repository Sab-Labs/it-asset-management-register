import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/design-system';
import { initialValues } from '@/features/master-data/form-spec';
import { ResourceForm } from '@/features/master-data/resource-form';
import { LOCATION_FIELDS } from '@/features/master-data/resources';
import { AccessDenied } from '@/features/shared/access-denied';
import { hasAnyPermission } from '@/lib/navigation';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'New location · IT Asset Management Register' };

export default async function NewLocationPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  if (!hasAnyPermission(user.permissions, ['admin.locations.manage'])) return <AccessDenied />;
  return (
    <>
      <PageHeader title="New location" />
      <Card>
        <ResourceForm
          fields={LOCATION_FIELDS}
          initial={initialValues(LOCATION_FIELDS)}
          mode="create"
          apiPath="/locations"
          basePath="/locations"
          submitLabel="Create location"
        />
      </Card>
    </>
  );
}
