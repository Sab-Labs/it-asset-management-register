import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/design-system';
import { LicenceForm } from '@/features/licences/licence-form';
import { AccessDenied } from '@/features/shared/access-denied';
import { hasAnyPermission } from '@/lib/navigation';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Add licence · IT Asset Management Register' };

export default async function NewLicencePage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  if (!hasAnyPermission(user.permissions, ['licenses.manage'])) return <AccessDenied />;
  return (
    <>
      <PageHeader
        title="Add licence"
        description="Add one record per licence, with the number of seats it covers."
      />
      <Card>
        <LicenceForm />
      </Card>
    </>
  );
}
