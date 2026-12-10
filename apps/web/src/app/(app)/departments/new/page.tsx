import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/design-system';
import { initialValues } from '@/features/master-data/form-spec';
import { employeeOptions } from '@/features/master-data/options';
import { ResourceForm } from '@/features/master-data/resource-form';
import { departmentFields } from '@/features/master-data/resources';
import { AccessDenied } from '@/features/shared/access-denied';
import { hasAnyPermission } from '@/lib/navigation';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'New department · IT Asset Management Register' };

export default async function NewDepartmentPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  if (!hasAnyPermission(user.permissions, ['admin.departments.manage'])) return <AccessDenied />;
  const fields = departmentFields(await employeeOptions());
  return (
    <>
      <PageHeader title="New department" />
      <Card>
        <ResourceForm
          fields={fields}
          initial={initialValues(fields)}
          mode="create"
          apiPath="/departments"
          basePath="/departments"
          submitLabel="Create department"
        />
      </Card>
    </>
  );
}
