import type { ReactNode } from 'react';
import { Badge } from '@/design-system';
import type { AssignmentStatus } from '@/lib/api-types';
import { ASSIGNMENT_STATUS_LABELS, ASSIGNMENT_STATUS_TONES } from './assignment-format';

export function AssignmentStatusBadge({
  status,
}: {
  readonly status: AssignmentStatus;
}): ReactNode {
  return <Badge tone={ASSIGNMENT_STATUS_TONES[status]}>{ASSIGNMENT_STATUS_LABELS[status]}</Badge>;
}
