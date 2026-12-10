import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Badge, Inline, TextLink } from '@/design-system';
import { ActiveBadge, MasterDataList } from '@/features/master-data/list-page';
import type { AssetCategory } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import type { SearchParams } from '@/lib/query';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Asset categories · IT Asset Management Register' };

export default async function AssetCategoriesPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.categories.manage']);
  return (
    <MasterDataList<AssetCategory>
      title="Asset categories"
      description="How assets are classified, and the extra details each kind records."
      caption="Asset categories"
      apiPath="/asset-categories"
      basePath="/asset-categories"
      newLabel={canManage ? 'New category' : undefined}
      searchPlaceholder="Code or name"
      params={await searchParams}
      rowKey={(row) => row.id}
      columns={[
        { header: 'Code', cell: (row) => row.code },
        {
          header: 'Name',
          cell: (row) => <TextLink href={`/asset-categories/${row.id}`}>{row.name}</TextLink>,
        },
        { header: 'Custom fields', cell: (row) => row.customFieldDefinitions.length },
        {
          header: 'Status',
          cell: (row) => (
            <Inline>
              <ActiveBadge isActive={row.isActive} />
              {row.isSystem ? <Badge tone="info">Default</Badge> : null}
            </Inline>
          ),
        },
      ]}
    />
  );
}
