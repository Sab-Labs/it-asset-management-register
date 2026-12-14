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
import {
  MAINTENANCE_PRIORITY_LABELS,
  MAINTENANCE_STATUS_LABELS,
} from '@/features/maintenance/maintenance-format';
import { MaintenanceStatusBadge } from '@/features/maintenance/maintenance-status-badge';
import { AccessDenied } from '@/features/shared/access-denied';
import type { MaintenanceRequest, Page } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Maintenance · IT Asset Management Register' };

/** The maintenance queue within the caller's scope (REQ Module 10). */
export default async function MaintenancePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const filters = {
    status: readParam(params, 'status'),
    priority: readParam(params, 'priority'),
    assignedToMe: readParam(params, 'assignedToMe'),
  };
  const page = readPage(params);
  const data = pageData(
    await serverGet<Page<MaintenanceRequest>>(
      `/maintenance-requests${toQuery({ ...filters, page, pageSize: 20 })}`,
    ),
  );
  if (data === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title="Maintenance"
        description="Repair requests, newest first. Filter by status to work through the queue."
      />
      <FilterBar method="get" aria-label="Filter maintenance requests">
        <Field label="Status">
          {(control) => (
            <Select {...control} name="status" defaultValue={filters.status ?? ''}>
              <option value="">Any</option>
              {Object.entries(MAINTENANCE_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Priority">
          {(control) => (
            <Select {...control} name="priority" defaultValue={filters.priority ?? ''}>
              <option value="">Any</option>
              {Object.entries(MAINTENANCE_PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Technician">
          {(control) => (
            <Select {...control} name="assignedToMe" defaultValue={filters.assignedToMe ?? ''}>
              <option value="">Anyone</option>
              <option value="true">Assigned to me</option>
            </Select>
          )}
        </Field>
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </FilterBar>
      {data.items.length === 0 ? (
        <EmptyState title="No maintenance requests found" description="Change the filters." />
      ) : (
        <DataTable
          caption="Maintenance requests"
          rows={data.items}
          rowKey={(record) => record.id}
          columns={[
            {
              header: 'Asset',
              cell: (record) => (
                <TextLink href={`/maintenance/${record.id}`}>
                  {`${record.asset.assetTag} · ${record.asset.name}`}
                </TextLink>
              ),
            },
            {
              header: 'Priority',
              cell: (record) => MAINTENANCE_PRIORITY_LABELS[record.priority],
            },
            {
              header: 'Status',
              cell: (record) => <MaintenanceStatusBadge status={record.status} />,
            },
            { header: 'Technician', cell: (record) => record.assignedTo?.email ?? '—' },
            { header: 'Reported', cell: (record) => formatDateTime(record.createdAt), muted: true },
          ]}
        />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `/maintenance${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}
