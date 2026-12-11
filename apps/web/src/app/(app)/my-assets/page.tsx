import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DataTable, EmptyState, PageHeader, Pagination, TextLink } from '@/design-system';
import { formatDate } from '@/features/assets/asset-format';
import { AssignmentActions } from '@/features/assignments/assignment-actions';
import { AssignmentStatusBadge } from '@/features/assignments/assignment-status-badge';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Assignment, Page } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { readPage, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My assets · IT Asset Management Register' };

/** REQ §3.5: the assets allocated to me, current and past, and what I still need to acknowledge. */
export default async function MyAssetsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const page = readPage(await searchParams);
  const data = pageData(
    await serverGet<Page<Assignment>>(`/me/assignments${toQuery({ page, pageSize: 20 })}`),
  );
  if (data === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title="My assets"
        description="Assets allocated to you. Acknowledge an allocation once you have received the asset."
      />
      {data.items.length === 0 ? (
        <EmptyState
          title="No assets allocated to you"
          description="Allocations appear here when an Asset Manager makes them."
        />
      ) : (
        <DataTable
          caption="My allocations"
          rows={data.items}
          rowKey={(assignment) => assignment.id}
          columns={[
            {
              header: 'Asset',
              cell: (assignment) => (
                <TextLink href={`/assignments/${assignment.id}`}>
                  {`${assignment.asset.assetTag} · ${assignment.asset.name}`}
                </TextLink>
              ),
            },
            {
              header: 'Status',
              cell: (assignment) => <AssignmentStatusBadge status={assignment.status} />,
            },
            { header: 'Allocated', cell: (assignment) => formatDate(assignment.allocatedOn) },
            {
              header: 'Action',
              cell: (assignment) => (
                <AssignmentActions
                  assignmentId={assignment.id}
                  status={assignment.status}
                  canApprove={false}
                  canAcknowledge
                  canCancel={false}
                />
              ),
            },
          ]}
        />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `/my-assets${toQuery({ page: target })}`}
      />
    </>
  );
}
