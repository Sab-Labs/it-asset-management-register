import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/design-system';
import { initialValues } from '@/features/master-data/form-spec';
import {
  departmentOptions,
  employeeOptions,
  locationOptions,
  userOptions,
} from '@/features/master-data/options';
import { ResourceForm } from '@/features/master-data/resource-form';
import { employeeFields } from '@/features/master-data/resources';
import { AccessDenied } from '@/features/shared/access-denied';
import { hasAnyPermission } from '@/lib/navigation';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'New employee · IT Asset Management Register' };

export default async function NewEmployeePage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  if (!hasAnyPermission(user.permissions, ['admin.employees.manage'])) return <AccessDenied />;
  const [departments, locations, managers, users] = await Promise.all([
    departmentOptions(),
    locationOptions(),
    employeeOptions(),
    userOptions(),
  ]);
  const fields = employeeFields({ departments, locations, managers, users });
  return (
    <>
      <PageHeader title="New employee" />
      <Card>
        <ResourceForm
          fields={fields}
          initial={initialValues(fields)}
          mode="create"
          apiPath="/employees"
          basePath="/employees"
          submitLabel="Create employee"
        />
      </Card>
    </>
  );
}
