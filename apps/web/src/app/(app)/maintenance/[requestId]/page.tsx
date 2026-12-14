import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, DataTable, EmptyState, Text } from '@/design-system';
import { AssetDocuments } from '@/features/assets/asset-documents';
import { todayIn } from '@/features/assignments/assignment-format';
import { MaintenanceActions } from '@/features/maintenance/maintenance-actions';
import { MAINTENANCE_STATUS_LABELS } from '@/features/maintenance/maintenance-format';
import { MaintenanceRecord } from '@/features/maintenance/maintenance-record';
import { RecordHeader } from '@/features/master-data/record-header';
import { AccessDenied } from '@/features/shared/access-denied';
import type {
  AssetDocument,
  MaintenanceEvent,
  MaintenanceRequest,
  OrganizationSettings,
  Technician,
} from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Maintenance request · IT Asset Management Register' };

export default async function MaintenanceRequestPage({
  params,
}: {
  readonly params: Promise<{ readonly requestId: string }>;
}): Promise<ReactNode> {
  const { requestId } = await params;
  const apiPath = `/maintenance-requests/${encodeURIComponent(requestId)}`;
  const user = await requireCurrentUser();
  // Outside the caller's scope comes back as 404, like a missing record.
  const request = pageData(await serverGet<MaintenanceRequest>(apiPath));
  if (request === null) return <AccessDenied />;
  const permissions = user.permissions;
  const canManage = hasAnyPermission(permissions, ['maintenance.manage']);
  const isAssignee = request.assignedTo?.id === user.id;
  const canWork = canManage || (isAssignee && hasAnyPermission(permissions, ['maintenance.work']));
  const isRequester = request.raisedBy.id === user.id;
  const canReadQueue = hasAnyPermission(permissions, [
    'maintenance.read',
    'maintenance.read.department',
  ]);
  // MNT-6: reports and invoices are for queue readers and the technician, not the requester alone.
  const canSeeDocuments = canReadQueue || isAssignee;
  const [history, settings, documents, technicians] = await Promise.all([
    serverGet<MaintenanceEvent[]>(`${apiPath}/history`),
    serverGet<OrganizationSettings>('/settings'),
    canSeeDocuments ? serverGet<AssetDocument[]>(`${apiPath}/documents`) : null,
    canManage ? serverGet<Technician[]>('/maintenance-requests/technicians') : null,
  ]);
  const currency = settings.ok ? settings.data.currency : 'USD';
  const today = todayIn(settings.ok ? settings.data.timeZone : 'UTC');

  return (
    <>
      <RecordHeader
        title="Maintenance request"
        description={`${request.asset.assetTag} · ${request.asset.name}`}
        backHref={canReadQueue ? '/maintenance' : '/my-assets'}
        backLabel={canReadQueue ? 'Back to maintenance' : 'Back to my assets'}
        justCreated={false}
      />
      <Card title="Record">
        <MaintenanceRecord request={request} currency={currency} />
      </Card>
      <MaintenanceActions
        requestId={request.id}
        status={request.status}
        canAssign={canManage}
        canWork={canWork}
        canCancel={canManage || (isRequester && request.status === 'open')}
        technicians={
          technicians !== null && technicians.ok
            ? technicians.data.map((technician) => ({
                value: technician.id,
                label: technician.fullName ?? technician.email,
              }))
            : []
        }
        today={today}
      />
      {documents === null ? null : (
        <Card
          title="Service reports and invoices"
          description="Files stay quarantined, and cannot be downloaded, until they pass a malware scan."
        >
          <AssetDocuments
            assetId={request.asset.id}
            documents={documents.ok ? documents.data : []}
            canManage={false}
            basePath={`/maintenance-requests/${request.id}/documents`}
            canUpload={canWork}
            uploadKinds={['service_report', 'invoice']}
          />
        </Card>
      )}
      <Card title="History">
        {!history.ok || history.data.length === 0 ? (
          <EmptyState title="No history" description="Status changes appear here." />
        ) : (
          <DataTable
            caption="Request history"
            rows={history.data}
            rowKey={(entry) => `${entry.createdAt}-${entry.toStatus}`}
            columns={[
              { header: 'When', cell: (entry) => formatDateTime(entry.createdAt) },
              {
                header: 'Change',
                cell: (entry) =>
                  entry.fromStatus === null
                    ? 'Reported'
                    : `${MAINTENANCE_STATUS_LABELS[entry.fromStatus]} → ${MAINTENANCE_STATUS_LABELS[entry.toStatus]}`,
              },
              { header: 'Note', cell: (entry) => entry.note ?? '—' },
              { header: 'By', cell: (entry) => entry.actor ?? '—', muted: true },
            ]}
          />
        )}
      </Card>
      {canSeeDocuments ? null : (
        <Text muted>Service reports are shared with IT Support and the asset team.</Text>
      )}
    </>
  );
}
