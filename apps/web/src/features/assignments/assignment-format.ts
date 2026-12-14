import type { Tone } from '@/design-system';
import type { AssignmentStatus } from '@/lib/api-types';

export const ASSIGNMENT_STATUS_LABELS: Readonly<Record<AssignmentStatus, string>> = {
  pending_approval: 'Awaiting approval',
  pending_acknowledgement: 'Awaiting acknowledgement',
  active: 'Active',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  returned: 'Returned',
  transferred: 'Transferred',
};

export const ASSIGNMENT_STATUS_TONES: Readonly<Record<AssignmentStatus, Tone>> = {
  pending_approval: 'warning',
  pending_acknowledgement: 'info',
  active: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
  returned: 'neutral',
  transferred: 'neutral',
};

export function isPending(status: AssignmentStatus): boolean {
  return status === 'pending_approval' || status === 'pending_acknowledgement';
}

/** Today's date (YYYY-MM-DD) in the organization's time zone; the API applies the same rule. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    // An unknown zone falls back to UTC; the API still has the final say.
    return now.toISOString().slice(0, 10);
  }
}
