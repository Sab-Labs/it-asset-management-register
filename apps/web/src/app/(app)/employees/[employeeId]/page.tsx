import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, DetailList, Stack } from '@/design-system';
import { initialValues } from '@/features/master-data/form-spec';
import { ActiveBadge } from '@/features/master-data/list-page';
import {
  departmentOptions,
  employeeOptions,
  locationOptions,
  userOptions,
  withCurrent,
} from '@/features/master-data/options';
import { RecordHeader } from '@/features/master-data/record-header';
import { ResourceForm } from '@/features/master-data/resource-form';
import { employeeFields } from '@/features/master-data/resources';
import { RecordStatusPanel } from '@/features/master-data/status-panel';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Employee } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readParam } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Employee · IT Asset Management Register' };

interface EmployeePageProps {
  readonly params: Promise<{ readonly employeeId: string }>;
  readonly searchParams: Promise<SearchParams>;
}

export default async function EmployeePage({
  params,
  searchParams,
}: EmployeePageProps): Promise<ReactNode> {
  const { employeeId } = await params;
  const apiPath = `/employees/${encodeURIComponent(employeeId)}`;
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.employees.manage']);
  // A record outside a department manager's scope comes back as 404, like a missing one.
  const employee = pageData(await serverGet<Employee>(apiPath));
  if (employee === null) return <AccessDenied />;

  const linkedUser =
    employee.userId === null
      ? null
      : { id: employee.userId, name: employee.userEmail ?? 'Linked account' };

  return (
    <>
      <RecordHeader
        title={employee.fullName}
        description={`Employee ${employee.employeeCode}`}
        backHref="/employees"
        backLabel="Back to employees"
        justCreated={readParam(await searchParams, 'created') === '1'}
      />
      <Card title="Details">
        <DetailList
          items={[
            { label: 'Status', value: <ActiveBadge isActive={employee.isActive} /> },
            { label: 'Work email', value: employee.email },
            { label: 'Contact number', value: employee.contactNumber ?? '—' },
            { label: 'Designation', value: employee.designation ?? '—' },
            { label: 'Department', value: employee.department?.name ?? '—' },
            { label: 'Location', value: employee.location?.name ?? '—' },
            { label: 'Reporting manager', value: employee.reportingManager?.name ?? '—' },
            { label: 'Sign-in account', value: employee.userEmail ?? 'None' },
            { label: 'Last changed', value: formatDateTime(employee.updatedAt) },
          ]}
        />
      </Card>
      {canManage ? (
        <EmployeeAdmin employee={employee} apiPath={apiPath} linkedUser={linkedUser} />
      ) : null}
    </>
  );
}

async function EmployeeAdmin({
  employee,
  apiPath,
  linkedUser,
}: {
  readonly employee: Employee;
  readonly apiPath: string;
  readonly linkedUser: { readonly id: string; readonly name: string } | null;
}): Promise<ReactNode> {
  const [departments, locations, managers, users] = await Promise.all([
    departmentOptions(),
    locationOptions(),
    employeeOptions(employee.id),
    userOptions(),
  ]);
  const fields = employeeFields({
    departments: withCurrent(departments, employee.department),
    locations: withCurrent(locations, employee.location),
    managers: withCurrent(managers, employee.reportingManager),
    users: withCurrent(users, linkedUser),
  });
  return (
    <Stack gap="lg">
      <Card title="Edit">
        <ResourceForm
          fields={fields}
          initial={initialValues(fields, {
            ...employee,
            departmentId: employee.department?.id,
            locationId: employee.location?.id,
            reportingManagerId: employee.reportingManager?.id,
          })}
          mode="update"
          apiPath={apiPath}
          basePath="/employees"
          expectedUpdatedAt={employee.updatedAt}
          submitLabel="Save changes"
        />
      </Card>
      <RecordStatusPanel
        apiPath={apiPath}
        recordLabel={employee.fullName}
        isActive={employee.isActive}
        expectedUpdatedAt={employee.updatedAt}
        deactivateNote="Not possible while they head an active department. Their history is kept."
      />
    </Stack>
  );
}
