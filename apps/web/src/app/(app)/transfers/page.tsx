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
import { AccessDenied } from '@/features/shared/access-denied';
import {
  describeMove,
  TRANSFER_KIND_LABELS,
  TRANSFER_STATUS_LABELS,
} from '@/features/transfers/transfer-format';
import { TransferStatusBadge } from '@/features/transfers/transfer-status-badge';
import type { Page, Transfer } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Transfers · IT Asset Management Register' };

/** Transfer history; filtered to "Awaiting approval" it is the approval queue. */
export default async function TransfersPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const filters = {
    status: readParam(params, 'status'),
    kind: readParam(params, 'kind'),
    assetId: readParam(params, 'assetId'),
    employeeId: readParam(params, 'employeeId'),
  };
  const page = readPage(params);
  const data = pageData(
    await serverGet<Page<Transfer>>(`/transfers${toQuery({ ...filters, page, pageSize: 20 })}`),
  );
  if (data === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title="Transfers"
        description="Moves between employees, departments and locations, newest first."
      />
      <FilterBar method="get" aria-label="Filter transfers">
        <Field label="Status">
          {(control) => (
            <Select {...control} name="status" defaultValue={filters.status ?? ''}>
              <option value="">Any</option>
              {Object.entries(TRANSFER_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Kind">
          {(control) => (
            <Select {...control} name="kind" defaultValue={filters.kind ?? ''}>
              <option value="">Any</option>
              {Object.entries(TRANSFER_KIND_LABELS).map(([value, label]) => (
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
        <EmptyState title="No transfers found" description="Change the filters." />
      ) : (
        <DataTable
          caption="Transfers"
          rows={data.items}
          rowKey={(record) => record.id}
          columns={[
            {
              header: 'Asset',
              cell: (record) => (
                <TextLink href={`/transfers/${record.id}`}>{record.asset.assetTag}</TextLink>
              ),
            },
            { header: 'Kind', cell: (record) => TRANSFER_KIND_LABELS[record.kind] },
            { header: 'From', cell: (record) => describeMove(record).from },
            { header: 'To', cell: (record) => describeMove(record).to },
            { header: 'Status', cell: (record) => <TransferStatusBadge status={record.status} /> },
            { header: 'Date', cell: (record) => formatDate(record.transferDate), muted: true },
          ]}
        />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `/transfers${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}
