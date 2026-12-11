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
import { ASSIGNMENT_STATUS_LABELS } from '@/features/assignments/assignment-format';
import { AssignmentStatusBadge } from '@/features/assignments/assignment-status-badge';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Assignment, Page } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Assignments · IT Asset Management Register' };

export default async function AssignmentsPage({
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
    await serverGet<Page<Assignment>>(`/assignments${toQuery({ ...filters, page, pageSize: 20 })}`),
  );
  if (data === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title="Assignments"
        description="Allocations of assets to employees, newest first. Open one to act on it."
      />
      <FilterBar method="get" aria-label="Filter assignments">
        <Field label="Status">
          {(control) => (
            <Select {...control} name="status" defaultValue={filters.status ?? ''}>
              <option value="">Any</option>
              {Object.entries(ASSIGNMENT_STATUS_LABELS).map(([value, label]) => (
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
        <EmptyState title="No assignments found" description="Change the filters." />
      ) : (
        <DataTable
          caption="Assignments"
          rows={data.items}
          rowKey={(assignment) => assignment.id}
          columns={[
            {
              header: 'Asset',
              cell: (assignment) => (
                <TextLink href={`/assignments/${assignment.id}`}>
                  {assignment.asset.assetTag}
                </TextLink>
              ),
            },
            { header: 'Name', cell: (assignment) => assignment.asset.name },
            {
              header: 'Employee',
              cell: (assignment) =>
                `${assignment.employee.fullName} (${assignment.employee.employeeCode})`,
            },
            {
              header: 'Status',
              cell: (assignment) => <AssignmentStatusBadge status={assignment.status} />,
            },
            {
              header: 'Allocated',
              cell: (assignment) => formatDate(assignment.allocatedOn),
              muted: true,
            },
          ]}
        />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `/assignments${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}
