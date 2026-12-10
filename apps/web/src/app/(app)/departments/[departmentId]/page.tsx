import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, Columns, DetailList } from '@/design-system';
import { initialValues } from '@/features/master-data/form-spec';
import { ActiveBadge } from '@/features/master-data/list-page';
import { employeeOptions, withCurrent } from '@/features/master-data/options';
import { RecordHeader } from '@/features/master-data/record-header';
import { ResourceForm } from '@/features/master-data/resource-form';
import { departmentFields } from '@/features/master-data/resources';
import { RecordStatusPanel } from '@/features/master-data/status-panel';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Department } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readParam } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Department · IT Asset Management Register' };

interface DepartmentPageProps {
  readonly params: Promise<{ readonly departmentId: string }>;
  readonly searchParams: Promise<SearchParams>;
}

export default async function DepartmentPage({
  params,
  searchParams,
}: DepartmentPageProps): Promise<ReactNode> {
  const { departmentId } = await params;
  const apiPath = `/departments/${encodeURIComponent(departmentId)}`;
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.departments.manage']);
  const department = pageData(await serverGet<Department>(apiPath));
  if (department === null) return <AccessDenied />;

  const manager =
    department.managerEmployeeId === null
      ? null
      : { id: department.managerEmployeeId, name: department.managerName ?? 'Current head' };
  const fields = canManage ? departmentFields(withCurrent(await employeeOptions(), manager)) : [];

  return (
    <>
      <RecordHeader
        title={department.name}
        description={`Department ${department.code}`}
        backHref="/departments"
        backLabel="Back to departments"
        justCreated={readParam(await searchParams, 'created') === '1'}
      />
      <Card title="Details">
        <DetailList
          items={[
            { label: 'Code', value: department.code },
            { label: 'Status', value: <ActiveBadge isActive={department.isActive} /> },
            { label: 'Head', value: department.managerName ?? '—' },
            { label: 'Active employees', value: department.activeEmployeeCount },
            { label: 'Description', value: department.description ?? '—' },
            { label: 'Last changed', value: formatDateTime(department.updatedAt) },
          ]}
        />
      </Card>
      {canManage ? (
        <Columns>
          <Card title="Edit">
            <ResourceForm
              fields={fields}
              initial={initialValues(fields, { ...department })}
              mode="update"
              apiPath={apiPath}
              basePath="/departments"
              expectedUpdatedAt={department.updatedAt}
              submitLabel="Save changes"
            />
          </Card>
          <RecordStatusPanel
            apiPath={apiPath}
            recordLabel={department.name}
            isActive={department.isActive}
            expectedUpdatedAt={department.updatedAt}
            deactivateNote="Only possible when no active employees belong to it. Its history is kept."
          />
        </Columns>
      ) : null}
    </>
  );
}
