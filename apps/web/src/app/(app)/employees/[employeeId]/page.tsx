import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, DataTable, DetailList, EmptyState, Stack, TextLink } from '@/design-system';
import { formatDate } from '@/features/assets/asset-format';
import { AssignmentStatusBadge } from '@/features/assignments/assignment-status-badge';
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
import type { Assignment, Employee, Page } from '@/lib/api-types';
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
      {hasAnyPermission(user.permissions, ['assignments.read', 'assignments.read.department']) ? (
        <Card title="Assets" description="Current and past allocations to this employee.">
          <EmployeeAssignments employeeId={employee.id} />
        </Card>
      ) : null}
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
        deactivateNote="Not possible while they head an active department or hold assets. Their history is kept."
      />
    </Stack>
  );
}

/** US-28: the latest allocations, newest first; the assignments page has the full list. */
async function EmployeeAssignments({
  employeeId,
}: {
  readonly employeeId: string;
}): Promise<ReactNode> {
  const query = `?employeeId=${encodeURIComponent(employeeId)}&pageSize=20`;
  const result = await serverGet<Page<Assignment>>(`/assignments${query}`);
  const items = result.ok ? result.data.items : [];
  if (items.length === 0) {
    return (
      <EmptyState
        title="No allocations"
        description="Assets allocated to this employee appear here."
      />
    );
  }
  return (
    <DataTable
      caption="Allocations to this employee"
      rows={items}
      rowKey={(assignment) => assignment.id}
      columns={[
        {
          header: 'Asset',
          cell: (assignment) => (
            <TextLink href={`/assignments/${assignment.id}`}>
              {`${assignment.asset.assetTag} · ${assignment.asset.name}`}
            </TextLink>
          ),
        },
        {
          header: 'Status',
          cell: (assignment) => <AssignmentStatusBadge status={assignment.status} />,
        },
        {
          header: 'Allocated',
          cell: (assignment) => formatDate(assignment.allocatedOn),
          muted: true,
        },
      ]}
    />
  );
}
