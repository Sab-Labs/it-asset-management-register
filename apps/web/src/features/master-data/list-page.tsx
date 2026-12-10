import type { ReactNode } from 'react';
import {
  Badge,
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
} from '@/design-system';
import type { Column } from '@/design-system';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Page } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export interface MasterDataListProps<Row> {
  readonly title: string;
  readonly description: string;
  readonly caption: string;
  /** API collection, e.g. `/departments`. */
  readonly apiPath: string;
  /** Web route, e.g. `/departments`. */
  readonly basePath: string;
  readonly newLabel?: string | undefined;
  readonly searchPlaceholder: string;
  readonly columns: readonly Column<Row>[];
  readonly params: SearchParams;
  /** Extra filters, rendered inside the filter bar; their names are listed in `extraFilterNames`. */
  readonly extraFilters?: ReactNode;
  readonly extraFilterNames?: readonly string[];
  readonly rowKey: (row: Row) => string;
}

/** List page shared by the master-data resources: filters in the URL, table, paging. */
export async function MasterDataList<Row>({
  title,
  description,
  caption,
  apiPath,
  basePath,
  newLabel,
  searchPlaceholder,
  columns,
  params,
  extraFilters,
  extraFilterNames = [],
  rowKey,
}: MasterDataListProps<Row>): Promise<ReactNode> {
  const filters: Record<string, string | undefined> = {
    search: readParam(params, 'search'),
    isActive: readParam(params, 'isActive'),
  };
  for (const name of extraFilterNames) filters[name] = readParam(params, name);
  const page = readPage(params);

  const data = pageData(
    await serverGet<Page<Row>>(`${apiPath}${toQuery({ ...filters, page, pageSize: 20 })}`),
  );
  if (data === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          newLabel === undefined ? undefined : (
            <ButtonLink href={`${basePath}/new`} variant="primary">
              {newLabel}
            </ButtonLink>
          )
        }
      />
      <FilterBar method="get" aria-label={`Filter ${title.toLowerCase()}`}>
        <Field label="Search">
          {(control) => (
            <Input
              {...control}
              name="search"
              type="search"
              defaultValue={filters.search}
              maxLength={100}
              placeholder={searchPlaceholder}
            />
          )}
        </Field>
        <Field label="Status">
          {(control) => (
            <Select {...control} name="isActive" defaultValue={filters.isActive ?? ''}>
              <option value="">Any</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>
          )}
        </Field>
        {extraFilters}
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </FilterBar>
      {data.items.length === 0 ? (
        <EmptyState title={`No ${title.toLowerCase()} found`} description="Change the filters." />
      ) : (
        <DataTable caption={caption} rows={data.items} rowKey={rowKey} columns={columns} />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `${basePath}${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}

export function ActiveBadge({ isActive }: { readonly isActive: boolean }): ReactNode {
  return isActive ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>;
}
