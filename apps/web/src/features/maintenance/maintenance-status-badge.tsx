import type { ReactNode } from 'react';
import { Badge } from '@/design-system';
import type { MaintenanceStatus } from '@/lib/api-types';
import { MAINTENANCE_STATUS_LABELS, MAINTENANCE_STATUS_TONES } from './maintenance-format';

export function MaintenanceStatusBadge({
  status,
}: {
  readonly status: MaintenanceStatus;
}): ReactNode {
  return <Badge tone={MAINTENANCE_STATUS_TONES[status]}>{MAINTENANCE_STATUS_LABELS[status]}</Badge>;
}
