import { badRequest, conflict } from '../common/app-error';
import type { AssetStatusCode } from '../assets/asset-rules';
import type { AssignmentStatus } from '../generated/prisma/enums';

/** ALC-1. The first three are open: the asset is Reserved or Assigned while one exists. */
export const ASSIGNMENT_STATUS_CODES = [
  'pending_approval',
  'pending_acknowledgement',
  'active',
  'rejected',
  'cancelled',
  'returned',
  'transferred',
] as const;
export type AssignmentStatusCode = (typeof ASSIGNMENT_STATUS_CODES)[number];

export type AssignmentAction = 'approve' | 'reject' | 'acknowledge' | 'cancel';

const OPEN: readonly AssignmentStatusCode[] = [
  'pending_approval',
  'pending_acknowledgement',
  'active',
];

/** Database values of the open statuses, for queries and the partial unique index. */
export const OPEN_ASSIGNMENT_STATUSES: AssignmentStatus[] = [
  'PENDING_APPROVAL',
  'PENDING_ACKNOWLEDGEMENT',
  'ACTIVE',
];

const TRANSITIONS: Readonly<
  Record<AssignmentAction, Partial<Record<AssignmentStatusCode, AssignmentStatusCode>>>
> = {
  approve: { pending_approval: 'pending_acknowledgement' },
  reject: { pending_approval: 'rejected' },
  acknowledge: { pending_acknowledgement: 'active' },
  cancel: { pending_approval: 'cancelled', pending_acknowledgement: 'cancelled' },
};

const PAST_TENSE: Readonly<Record<AssignmentAction, string>> = {
  approve: 'approved',
  reject: 'rejected',
  acknowledge: 'acknowledged',
  cancel: 'cancelled',
};

const STATUS_TO_DB: Readonly<Record<AssignmentStatusCode, AssignmentStatus>> = {
  pending_approval: 'PENDING_APPROVAL',
  pending_acknowledgement: 'PENDING_ACKNOWLEDGEMENT',
  active: 'ACTIVE',
  rejected: 'REJECTED',
  cancelled: 'CANCELLED',
  returned: 'RETURNED',
  transferred: 'TRANSFERRED',
};

const ASSET_AFTER: Readonly<Record<AssignmentAction, AssetStatusCode | null>> = {
  approve: null,
  reject: 'available',
  acknowledge: 'assigned',
  cancel: 'available',
};

export function isOpenAssignment(status: AssignmentStatusCode): boolean {
  return OPEN.includes(status);
}

/** The status an action leads to; any other combination is a 409 (T83). */
export function nextAssignmentStatus(
  from: AssignmentStatusCode,
  action: AssignmentAction,
): AssignmentStatusCode {
  const to = TRANSITIONS[action][from];
  if (to === undefined) {
    throw conflict(
      'INVALID_ASSIGNMENT_STATE',
      `This assignment is ${from.replace(/_/g, ' ')}, so it cannot be ${PAST_TENSE[action]}`,
    );
  }
  return to;
}

/** Where the asset goes when the action succeeds; null leaves it Reserved. */
export function assetStatusAfter(action: AssignmentAction): AssetStatusCode | null {
  return ASSET_AFTER[action];
}

export function initialAssignmentStatus(approvalEnabled: boolean): AssignmentStatusCode {
  return approvalEnabled ? 'pending_approval' : 'pending_acknowledgement';
}

export function toDbAssignmentStatus(status: AssignmentStatusCode): AssignmentStatus {
  return STATUS_TO_DB[status];
}

export function fromDbAssignmentStatus(status: AssignmentStatus): AssignmentStatusCode {
  const code = ASSIGNMENT_STATUS_CODES.find((candidate) => STATUS_TO_DB[candidate] === status);
  if (code === undefined) {
    throw new Error(`Unknown assignment status ${status}`);
  }
  return code;
}

/** Today's calendar date (YYYY-MM-DD) in the organization's time zone. */
export function todayInTimeZone(timeZone: string, now: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** ALC-2: not in the future, and not before the asset was bought. Dates are YYYY-MM-DD. */
export function assertAllocationDate(
  allocatedOn: string,
  today: string,
  purchaseDate: string | null,
): void {
  if (allocatedOn > today) {
    throw badRequest('INVALID_ALLOCATION_DATE', 'The allocation date cannot be in the future');
  }
  if (purchaseDate !== null && allocatedOn < purchaseDate) {
    throw badRequest(
      'INVALID_ALLOCATION_DATE',
      'The allocation date cannot be before the purchase date',
    );
  }
}
