import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { TextLink } from '@/design-system';
import { ActiveBadge, MasterDataList } from '@/features/master-data/list-page';
import type { Location } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import type { SearchParams } from '@/lib/query';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Locations · IT Asset Management Register' };

export default async function LocationsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.locations.manage']);
  return (
    <MasterDataList<Location>
      title="Locations"
      description="Offices and sites where people and assets are based."
      caption="Locations"
      apiPath="/locations"
      basePath="/locations"
      newLabel={canManage ? 'New location' : undefined}
      searchPlaceholder="Code or name"
      params={await searchParams}
      rowKey={(row) => row.id}
      columns={[
        { header: 'Code', cell: (row) => row.code },
        {
          header: 'Name',
          cell: (row) => <TextLink href={`/locations/${row.id}`}>{row.name}</TextLink>,
        },
        { header: 'Address', cell: (row) => row.address ?? '—', muted: true },
        { header: 'Active employees', cell: (row) => row.activeEmployeeCount },
        { header: 'Status', cell: (row) => <ActiveBadge isActive={row.isActive} /> },
      ]}
    />
  );
}
