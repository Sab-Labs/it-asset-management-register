import type { ReactNode } from 'react';
import { Badge } from '@/design-system';
import type { ReturnStatus } from '@/lib/api-types';
import { RETURN_STATUS_LABELS, RETURN_STATUS_TONES } from './return-format';

export function ReturnStatusBadge({ status }: { readonly status: ReturnStatus }): ReactNode {
  return <Badge tone={RETURN_STATUS_TONES[status]}>{RETURN_STATUS_LABELS[status]}</Badge>;
}
