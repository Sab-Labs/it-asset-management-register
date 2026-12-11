import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Button,
  ButtonLink,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  Input,
  PageHeader,
  Pagination,
  Select,
  TextLink,
} from '@/design-system';
import { CONDITION_LABELS, STATUS_LABELS } from '@/features/assets/asset-format';
import { activeCategories } from '@/features/assets/asset-options';
import { AssetStatusBadge } from '@/features/assets/asset-status-badge';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Asset, Page } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Assets · IT Asset Management Register' };

const FILTERS = ['search', 'status', 'categoryId', 'condition'] as const;

export default async function AssetsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const user = await requireCurrentUser();
  const filters: Record<string, string | undefined> = {};
  for (const name of FILTERS) filters[name] = readParam(params, name);
  const page = readPage(params);

  const data = pageData(
    await serverGet<Page<Asset>>(`/assets${toQuery({ ...filters, page, pageSize: 20 })}`),
  );
  if (data === null) return <AccessDenied />;
  const categories = await activeCategories();
  const canManage = hasAnyPermission(user.permissions, ['assets.manage']);

  return (
    <>
      <PageHeader
        title="Assets"
        description="The asset register."
        actions={
          canManage ? (
            <ButtonLink href="/assets/new" variant="primary">
              Register asset
            </ButtonLink>
          ) : undefined
        }
      />
      <FilterBar method="get" aria-label="Filter assets">
        <Field label="Search">
          {(control) => (
            <Input
              {...control}
              name="search"
              type="search"
              defaultValue={filters['search']}
              maxLength={100}
              placeholder="Tag, name, serial, make or model"
            />
          )}
        </Field>
        <Field label="Status">
          {(control) => (
            <Select {...control} name="status" defaultValue={filters['status'] ?? ''}>
              <option value="">Any</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Category">
          {(control) => (
            <Select {...control} name="categoryId" defaultValue={filters['categoryId'] ?? ''}>
              <option value="">Any</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Condition">
          {(control) => (
            <Select {...control} name="condition" defaultValue={filters['condition'] ?? ''}>
              <option value="">Any</option>
              {Object.entries(CONDITION_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </FilterBar>
      {data.items.length === 0 ? (
        <EmptyState title="No assets found" description="Change the filters." />
      ) : (
        <DataTable
          caption="Assets"
          rows={data.items}
          rowKey={(asset) => asset.id}
          columns={[
            {
              header: 'Tag',
              cell: (asset) => <TextLink href={`/assets/${asset.id}`}>{asset.assetTag}</TextLink>,
            },
            { header: 'Name', cell: (asset) => asset.name },
            { header: 'Category', cell: (asset) => asset.category.name },
            { header: 'Status', cell: (asset) => <AssetStatusBadge status={asset.status} /> },
            { header: 'Department', cell: (asset) => asset.department?.name ?? '—', muted: true },
            { header: 'Location', cell: (asset) => asset.location?.name ?? '—', muted: true },
          ]}
        />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `/assets${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}
