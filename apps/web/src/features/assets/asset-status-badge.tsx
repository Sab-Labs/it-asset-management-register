import type { ReactNode } from 'react';
import { Badge } from '@/design-system';
import type { Tone } from '@/design-system';
import type { AssetStatus } from '@/lib/api-types';
import { STATUS_LABELS } from './asset-format';

const TONES: Readonly<Record<AssetStatus, Tone>> = {
  available: 'success',
  reserved: 'info',
  assigned: 'info',
  pending_inspection: 'warning',
  maintenance: 'warning',
  retired: 'neutral',
  lost: 'danger',
};

export function AssetStatusBadge({ status }: { readonly status: AssetStatus }): ReactNode {
  return <Badge tone={TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}
