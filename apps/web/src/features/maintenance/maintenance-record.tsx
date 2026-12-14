import type { ReactNode } from 'react';
import { DetailList } from '@/design-system';
import { formatDate, formatMoney, STATUS_LABELS } from '@/features/assets/asset-format';
import type { MaintenanceRequest } from '@/lib/api-types';
import { formatDateTime } from '@/lib/query';
import { MAINTENANCE_PRIORITY_LABELS } from './maintenance-format';
import { MaintenanceStatusBadge } from './maintenance-status-badge';

function text(value: string | null): string {
  return value ?? '—';
}

/** The maintenance record (REQ Module 10): the problem, who works on it, and the outcome. */
export function MaintenanceRecord({
  request,
  currency,
}: {
  readonly request: MaintenanceRequest;
  readonly currency: string;
}): ReactNode {
  return (
    <DetailList
      items={[
        { label: 'Status', value: <MaintenanceStatusBadge status={request.status} /> },
        { label: 'Asset', value: `${request.asset.assetTag} · ${request.asset.name}` },
        { label: 'Asset status', value: STATUS_LABELS[request.asset.status] },
        { label: 'Problem', value: request.issueDescription },
        { label: 'Priority', value: MAINTENANCE_PRIORITY_LABELS[request.priority] },
        { label: 'Reported by', value: request.raisedBy.email },
        { label: 'Reported', value: formatDateTime(request.createdAt) },
        { label: 'Technician', value: request.assignedTo?.email ?? 'Not assigned' },
        { label: 'Work started', value: formatDate(request.startDate) },
        { label: 'Completed', value: formatDate(request.completionDate) },
        { label: 'Resolution', value: text(request.resolutionNotes) },
        { label: 'Service provider', value: text(request.serviceProvider) },
        { label: 'Repair cost', value: formatMoney(request.repairCost, currency) },
        ...(request.cancelReason === null
          ? []
          : [{ label: 'Cancellation reason', value: request.cancelReason }]),
      ]}
    />
  );
}
