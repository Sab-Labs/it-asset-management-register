import type { Tone } from '@/design-system';
import type { InspectionOutcome, ReturnStatus } from '@/lib/api-types';

export const RETURN_STATUS_LABELS: Readonly<Record<ReturnStatus, string>> = {
  pending_inspection: 'Awaiting inspection',
  completed: 'Completed',
};

export const RETURN_STATUS_TONES: Readonly<Record<ReturnStatus, Tone>> = {
  pending_inspection: 'warning',
  completed: 'success',
};

/** The asset's next status after inspection (BR-20). */
export const OUTCOME_LABELS: Readonly<Record<InspectionOutcome, string>> = {
  available: 'Available again',
  maintenance: 'Needs maintenance',
  lost: 'Lost',
  retired: 'Retired',
};

/** The outcomes an inspector may choose; Retired is set only by retirement (RTR-1). */
export const OUTCOMES: readonly InspectionOutcome[] = ['available', 'maintenance', 'lost'];
