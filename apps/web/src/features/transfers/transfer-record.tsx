import type { ReactNode } from 'react';
import { DetailList } from '@/design-system';
import { formatDate } from '@/features/assets/asset-format';
import type { Transfer } from '@/lib/api-types';
import { formatDateTime } from '@/lib/query';
import { describeMove, TRANSFER_KIND_LABELS } from './transfer-format';
import { TransferStatusBadge } from './transfer-status-badge';

function text(value: string | null): string {
  return value ?? '—';
}

function when(value: string | null): string {
  return value === null ? '—' : formatDateTime(value);
}

/** The transfer record (REQ Module 8): what moved, from where to where, and each decision. */
export function TransferRecord({ transfer }: { readonly transfer: Transfer }): ReactNode {
  const move = describeMove(transfer);
  return (
    <DetailList
      items={[
        { label: 'Status', value: <TransferStatusBadge status={transfer.status} /> },
        { label: 'Asset', value: `${transfer.asset.assetTag} · ${transfer.asset.name}` },
        { label: 'Transfer', value: TRANSFER_KIND_LABELS[transfer.kind] },
        { label: 'From', value: move.from },
        { label: 'To', value: move.to },
        { label: 'Transfer date', value: formatDate(transfer.transferDate) },
        { label: 'Reason', value: transfer.reason },
        { label: 'Requested by', value: text(transfer.requestedBy) },
        { label: 'Requested', value: formatDateTime(transfer.requestedAt) },
        ...(transfer.decidedAt === null
          ? []
          : [
              { label: 'Decided by', value: text(transfer.decidedBy) },
              { label: 'Decided', value: when(transfer.decidedAt) },
              { label: 'Decision note', value: text(transfer.decisionReason) },
            ]),
        ...(transfer.cancelledAt === null
          ? []
          : [
              { label: 'Cancelled by', value: text(transfer.cancelledBy) },
              { label: 'Cancelled', value: when(transfer.cancelledAt) },
              { label: 'Cancellation reason', value: text(transfer.cancelReason) },
            ]),
        ...(transfer.kind === 'employee'
          ? [{ label: 'Acknowledged by the receiver', value: when(transfer.acknowledgedAt) }]
          : []),
        { label: 'Completed', value: when(transfer.completedAt) },
      ]}
    />
  );
}
