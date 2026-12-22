import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Button,
  ButtonLink,
  DataTable,
  EmptyState,
  Field,
  FilterActions,
  FilterBar,
  FilterGrow,
  Input,
  PageHeader,
  Pagination,
  Select,
  TextLink,
} from '@/design-system';
import { CONDITION_LABELS, STATUS_LABELS } from '@/features/assets/asset-format';
import { AssetExportAction, RegisterAssetAction } from '@/features/assets/asset-list-actions';
import { activeCategories } from '@/features/assets/asset-options';
import { AssetPicture } from '@/features/assets/asset-picture';
import { AssetStatusBadge } from '@/features/assets/asset-status-badge';
import { RegisterSections } from '@/features/licences/register-sections';
import { filterChoices } from '@/features/reports/report-options';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Asset, Page } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Assets · IT Asset Management Register' };

const FILTERS = [
  'search',
  'status',
  'categoryId',
  'condition',
  'departmentId',
  'locationId',
] as const;

interface Choice {
  readonly id: string;
  readonly name: string;
}

/** A choice of department, location or category; left out when there is nothing to choose. */
function ChoiceFilter({
  label,
  name,
  value,
  choices,
}: {
  readonly label: string;
  readonly name: string;
  readonly value: string | undefined;
  readonly choices: readonly Choice[];
}): ReactNode {
  if (choices.length === 0) return null;
  return (
    <Field label={label}>
      {(control) => (
        <Select {...control} name={name} defaultValue={value ?? ''}>
          <option value="">Any</option>
          {choices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

export default async function AssetsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const user = await requireCurrentUser();
  const filters: Record<string, string | undefined> = {};
  for (const name of FILTERS) filters[name] = readParam(params, name);
  const filtered = FILTERS.some((name) => filters[name] !== undefined);
  const page = readPage(params);

  const data = pageData(
    await serverGet<Page<Asset>>(`/assets${toQuery({ ...filters, page, pageSize: 20 })}`),
  );
  if (data === null) return <AccessDenied />;
  const [categories, choices] = await Promise.all([activeCategories(), filterChoices()]);

  return (
    <>
      <PageHeader
        title="Assets"
        description="The asset register: every asset in your view, with its status and place."
        actions={<RegisterAssetAction permissions={user.permissions} />}
      />
      <RegisterSections current="assets" permissions={user.permissions} />
      <FilterBar method="get" aria-label="Filter assets">
        <FilterGrow>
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
        </FilterGrow>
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
        <ChoiceFilter
          label="Category"
          name="categoryId"
          value={filters['categoryId']}
          choices={categories}
        />
        <ChoiceFilter
          label="Department"
          name="departmentId"
          value={filters['departmentId']}
          choices={choices.departments}
        />
        <ChoiceFilter
          label="Location"
          name="locationId"
          value={filters['locationId']}
          choices={choices.locations}
        />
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
        <FilterActions>
          <Button type="submit" variant="secondary">
            Apply
          </Button>
          {filtered ? (
            <ButtonLink href="/assets" variant="ghost">
              Clear filters
            </ButtonLink>
          ) : null}
          <AssetExportAction
            permissions={user.permissions}
            filters={filters}
            totalItems={data.totalItems}
          />
        </FilterActions>
      </FilterBar>
      {data.items.length === 0 ? (
        <EmptyState
          title="No assets found"
          description={
            filtered ? 'Nothing matches these filters.' : 'No assets are registered in your view.'
          }
          {...(filtered
            ? {
                action: (
                  <ButtonLink href="/assets" variant="secondary">
                    Clear filters
                  </ButtonLink>
                ),
              }
            : {})}
        />
      ) : (
        <DataTable
          caption="Assets"
          rows={data.items}
          rowKey={(asset) => asset.id}
          columns={[
            {
              header: 'Asset tag',
              code: true,
              cell: (asset) => <TextLink href={`/assets/${asset.id}`}>{asset.assetTag}</TextLink>,
            },
            { header: 'Photo', cell: (asset) => <AssetPicture asset={asset} /> },
            { header: 'Name', strong: true, cell: (asset) => asset.name },
            { header: 'Status', cell: (asset) => <AssetStatusBadge status={asset.status} /> },
            { header: 'Category', cell: (asset) => asset.category.name, muted: true },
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
