import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { TextLink } from '@/design-system';
import { ActiveBadge, MasterDataList } from '@/features/master-data/list-page';
import type { Department } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import type { SearchParams } from '@/lib/query';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Departments · IT Asset Management Register' };

export default async function DepartmentsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.departments.manage']);
  return (
    <MasterDataList<Department>
      title="Departments"
      description="Departments that hold employees and, later, assets."
      caption="Departments"
      apiPath="/departments"
      basePath="/departments"
      newLabel={canManage ? 'New department' : undefined}
      searchPlaceholder="Code or name"
      params={await searchParams}
      rowKey={(row) => row.id}
      columns={[
        { header: 'Code', cell: (row) => row.code },
        {
          header: 'Name',
          cell: (row) => <TextLink href={`/departments/${row.id}`}>{row.name}</TextLink>,
        },
        { header: 'Head', cell: (row) => row.managerName ?? '—', muted: true },
        { header: 'Active employees', cell: (row) => row.activeEmployeeCount },
        { header: 'Status', cell: (row) => <ActiveBadge isActive={row.isActive} /> },
      ]}
    />
  );
}
