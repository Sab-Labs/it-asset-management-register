import type { Tone } from '@/design-system';
import type { Transfer, TransferKind, TransferStatus } from '@/lib/api-types';

export const TRANSFER_KIND_LABELS: Readonly<Record<TransferKind, string>> = {
  employee: 'To another employee',
  department: 'To another department',
  location: 'To another location',
};

export const TRANSFER_STATUS_LABELS: Readonly<Record<TransferStatus, string>> = {
  pending_approval: 'Awaiting approval',
  pending_acknowledgement: 'Awaiting acknowledgement',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

export const TRANSFER_STATUS_TONES: Readonly<Record<TransferStatus, Tone>> = {
  pending_approval: 'warning',
  pending_acknowledgement: 'info',
  completed: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};

function person(value: { fullName: string; employeeCode: string } | null): string | null {
  return value === null ? null : `${value.fullName} (${value.employeeCode})`;
}

/** Where the asset came from and where it goes, in the terms of the transfer's kind. */
export function describeMove(transfer: Transfer): { from: string; to: string } {
  switch (transfer.kind) {
    case 'employee':
      return {
        from: person(transfer.fromEmployee) ?? '—',
        to: person(transfer.toEmployee) ?? '—',
      };
    case 'department':
      return {
        from: transfer.fromDepartment?.name ?? 'No department',
        to: transfer.toDepartment?.name ?? '—',
      };
    case 'location':
      return {
        from: transfer.fromLocation?.name ?? 'No location',
        to: transfer.toLocation?.name ?? '—',
      };
  }
}

export function isOpenTransfer(status: TransferStatus): boolean {
  return status === 'pending_approval' || status === 'pending_acknowledgement';
}
