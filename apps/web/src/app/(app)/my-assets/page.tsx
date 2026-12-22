import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Alert,
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  Pagination,
  Stack,
  Text,
  TextLink,
} from '@/design-system';
import { formatDate } from '@/features/assets/asset-format';
import { AssignmentActions } from '@/features/assignments/assignment-actions';
import { AssignmentStatusBadge } from '@/features/assignments/assignment-status-badge';
import { LICENCE_TYPE_LABELS, LicenceStateBadge } from '@/features/licences/licence-format';
import { MaintenanceStatusBadge } from '@/features/maintenance/maintenance-status-badge';
import { ReportProblemForm } from '@/features/maintenance/report-problem-form';
import { AcknowledgeReturnButton } from '@/features/returns/acknowledge-return-button';
import { ReturnStatusBadge } from '@/features/returns/return-status-badge';
import { AccessDenied } from '@/features/shared/access-denied';
import { TransferActions } from '@/features/transfers/transfer-actions';
import { describeMove } from '@/features/transfers/transfer-format';
import type {
  AssetReturn,
  Assignment,
  MaintenanceRequest,
  MyLicense,
  Page,
  Transfer,
} from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readPage, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'My assets · IT Asset Management Register' };

/** Allocations belong to an employee, so an account without one is refused whatever its role. */
async function Refused(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  if (user.employee !== null || !user.permissions.includes('assets.read.own')) {
    return <AccessDenied />;
  }
  return (
    <>
      <PageHeader title="My assets" />
      <Alert tone="info" title="Your account isn't linked to an employee record">
        This page lists the assets allocated to you as an employee. Ask an administrator to link
        your account.
      </Alert>
    </>
  );
}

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
  if (data === null) return <Refused />;
  // Returns of assets I held; acknowledging one is optional and never blocks inspection (RET-3).
  const returns = pageData(
    await serverGet<Page<AssetReturn>>(`/me/returns${toQuery({ pageSize: 20 })}`),
  );
  // Assets on their way to me from another employee; they become mine when I acknowledge (TRF-2).
  const incoming = pageData(
    await serverGet<Page<Transfer>>(
      `/me/transfers${toQuery({ status: 'pending_acknowledgement', pageSize: 20 })}`,
    ),
  );

  // Repair requests I raised or work on (REQ Module 10).
  const maintenance = pageData(
    await serverGet<Page<MaintenanceRequest>>(
      `/me/maintenance-requests${toQuery({ pageSize: 20 })}`,
    ),
  );
  // Software licence seats I hold now (LIC-2); there is nothing to acknowledge.
  const licences = pageData(
    await serverGet<Page<MyLicense>>(`/me/software-licenses${toQuery({ pageSize: 100 })}`),
  );
  const heldAssets = data.items
    .filter((assignment) => assignment.status === 'active')
    .map((assignment) => ({
      value: assignment.asset.id,
      label: `${assignment.asset.assetTag} · ${assignment.asset.name}`,
    }));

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
      {incoming === null || incoming.items.length === 0 ? null : (
        <Card
          title="Incoming transfers"
          description="Assets another employee is handing to you. Acknowledge once you have them."
        >
          <DataTable
            caption="Incoming transfers"
            rows={incoming.items}
            rowKey={(transfer) => transfer.id}
            columns={[
              {
                header: 'Asset',
                cell: (transfer) => (
                  <TextLink href={`/transfers/${transfer.id}`}>
                    {`${transfer.asset.assetTag} · ${transfer.asset.name}`}
                  </TextLink>
                ),
              },
              { header: 'From', cell: (transfer) => describeMove(transfer).from },
              { header: 'Date', cell: (transfer) => formatDate(transfer.transferDate) },
              {
                header: 'Action',
                cell: (transfer) => (
                  <TransferActions
                    transferId={transfer.id}
                    status={transfer.status}
                    canApprove={false}
                    canAcknowledge
                    canCancel={false}
                  />
                ),
              },
            ]}
          />
        </Card>
      )}
      {licences === null || licences.items.length === 0 ? null : (
        <Card title="My software licences">
          <DataTable
            caption="My software licences"
            rows={licences.items}
            rowKey={(licence) => licence.id}
            columns={[
              { header: 'Name', strong: true, cell: (licence) => licence.name },
              { header: 'Publisher', cell: (licence) => licence.publisher ?? '—' },
              { header: 'Type', cell: (licence) => LICENCE_TYPE_LABELS[licence.type] },
              { header: 'Assigned', cell: (licence) => formatDateTime(licence.assignedAt) },
              { header: 'Expires', cell: (licence) => formatDate(licence.expiryDate) },
              { header: 'State', cell: (licence) => <LicenceStateBadge state={licence.state} /> },
            ]}
          />
        </Card>
      )}
      <Card
        title="My maintenance requests"
        description="Problems you reported, or repairs assigned to you, newest first."
      >
        <Stack>
          {maintenance === null || maintenance.items.length === 0 ? (
            <Text muted>No maintenance requests.</Text>
          ) : (
            <DataTable
              caption="My maintenance requests"
              rows={maintenance.items}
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
                  header: 'Status',
                  cell: (record) => <MaintenanceStatusBadge status={record.status} />,
                },
                { header: 'Problem', cell: (record) => record.issueDescription },
              ]}
            />
          )}
          {heldAssets.length === 0 ? null : <ReportProblemForm assets={heldAssets} />}
        </Stack>
      </Card>
      <Card title="My returns" description="Assets you have handed back, newest first.">
        {returns === null || returns.items.length === 0 ? (
          <Text muted>You have not returned any assets.</Text>
        ) : (
          <DataTable
            caption="My returns"
            rows={returns.items}
            rowKey={(record) => record.id}
            columns={[
              {
                header: 'Asset',
                cell: (record) => (
                  <TextLink href={`/returns/${record.id}`}>
                    {`${record.asset.assetTag} · ${record.asset.name}`}
                  </TextLink>
                ),
              },
              { header: 'Status', cell: (record) => <ReturnStatusBadge status={record.status} /> },
              { header: 'Returned', cell: (record) => formatDate(record.returnedOn) },
              {
                header: 'Action',
                cell: (record) =>
                  record.acknowledgedAt === null ? (
                    <AcknowledgeReturnButton returnId={record.id} />
                  ) : (
                    'Acknowledged'
                  ),
              },
            ]}
          />
        )}
      </Card>
    </>
  );
}
