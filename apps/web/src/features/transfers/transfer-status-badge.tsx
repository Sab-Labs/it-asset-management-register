import type { ReactNode } from 'react';
import { Badge } from '@/design-system';
import type { TransferStatus } from '@/lib/api-types';
import { TRANSFER_STATUS_LABELS, TRANSFER_STATUS_TONES } from './transfer-format';

export function TransferStatusBadge({ status }: { readonly status: TransferStatus }): ReactNode {
  return <Badge tone={TRANSFER_STATUS_TONES[status]}>{TRANSFER_STATUS_LABELS[status]}</Badge>;
}
