import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Button,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  PageHeader,
  Pagination,
  Select,
  TextLink,
} from '@/design-system';
import { formatDate } from '@/features/assets/asset-format';
import { OUTCOME_LABELS, RETURN_STATUS_LABELS } from '@/features/returns/return-format';
import { ReturnStatusBadge } from '@/features/returns/return-status-badge';
import { AccessDenied } from '@/features/shared/access-denied';
import type { AssetReturn, Page } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Returns · IT Asset Management Register' };

/** Return history, and the inspection queue when filtered to "Awaiting inspection". */
export default async function ReturnsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const filters = {
    status: readParam(params, 'status'),
    employeeId: readParam(params, 'employeeId'),
    assetId: readParam(params, 'assetId'),
  };
  const page = readPage(params);
  const data = pageData(
    await serverGet<Page<AssetReturn>>(`/returns${toQuery({ ...filters, page, pageSize: 20 })}`),
  );
  if (data === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title="Returns"
        description="Returned assets, newest first. A returned asset is not available until it is inspected."
      />
      <FilterBar method="get" aria-label="Filter returns">
        <Field label="Status">
          {(control) => (
            <Select {...control} name="status" defaultValue={filters.status ?? ''}>
              <option value="">Any</option>
              {Object.entries(RETURN_STATUS_LABELS).map(([value, label]) => (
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
        <EmptyState title="No returns found" description="Change the filters." />
      ) : (
        <DataTable
          caption="Returns"
          rows={data.items}
          rowKey={(record) => record.id}
          columns={[
            {
              header: 'Asset',
              cell: (record) => (
                <TextLink href={`/returns/${record.id}`}>{record.asset.assetTag}</TextLink>
              ),
            },
            { header: 'Name', cell: (record) => record.asset.name },
            {
              header: 'Returned by',
              cell: (record) => `${record.employee.fullName} (${record.employee.employeeCode})`,
            },
            { header: 'Status', cell: (record) => <ReturnStatusBadge status={record.status} /> },
            {
              header: 'Outcome',
              cell: (record) =>
                record.inspectionOutcome === null ? '—' : OUTCOME_LABELS[record.inspectionOutcome],
            },
            { header: 'Returned', cell: (record) => formatDate(record.returnedOn), muted: true },
          ]}
        />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `/returns${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}
