import { badRequest, conflict } from '../common/app-error';
import type { TransferKind, TransferStatus } from '../generated/prisma/enums';

export const TRANSFER_KINDS = ['employee', 'department', 'location'] as const;
export type TransferKindCode = (typeof TRANSFER_KINDS)[number];

/** The first two are open: at most one per asset (`uq_asset_transfers_open_asset`). */
export const TRANSFER_STATUS_CODES = [
  'pending_approval',
  'pending_acknowledgement',
  'completed',
  'rejected',
  'cancelled',
] as const;
export type TransferStatusCode = (typeof TRANSFER_STATUS_CODES)[number];

export type TransferAction = 'approve' | 'reject' | 'acknowledge' | 'cancel';

export const OPEN_TRANSFER_STATUSES: TransferStatus[] = [
  'PENDING_APPROVAL',
  'PENDING_ACKNOWLEDGEMENT',
];

const TRANSITIONS: Readonly<
  Record<TransferAction, Partial<Record<TransferStatusCode, TransferStatusCode>>>
> = {
  approve: { pending_approval: 'pending_acknowledgement' },
  reject: { pending_approval: 'rejected' },
  acknowledge: { pending_acknowledgement: 'completed' },
  cancel: { pending_approval: 'cancelled', pending_acknowledgement: 'cancelled' },
};

const PAST_TENSE: Readonly<Record<TransferAction, string>> = {
  approve: 'approved',
  reject: 'rejected',
  acknowledge: 'acknowledged',
  cancel: 'cancelled',
};

const STATUS_TO_DB: Readonly<Record<TransferStatusCode, TransferStatus>> = {
  pending_approval: 'PENDING_APPROVAL',
  pending_acknowledgement: 'PENDING_ACKNOWLEDGEMENT',
  completed: 'COMPLETED',
  rejected: 'REJECTED',
  cancelled: 'CANCELLED',
};

const KIND_TO_DB: Readonly<Record<TransferKindCode, TransferKind>> = {
  employee: 'EMPLOYEE',
  department: 'DEPARTMENT',
  location: 'LOCATION',
};

/** The status an action leads to; any other combination is a 409 (T91). */
export function nextTransferStatus(
  from: TransferStatusCode,
  action: TransferAction,
): TransferStatusCode {
  const to = TRANSITIONS[action][from];
  if (to === undefined) {
    throw conflict(
      'INVALID_TRANSFER_STATE',
      `This transfer is ${from.replace(/_/g, ' ')}, so it cannot be ${PAST_TENSE[action]}`,
    );
  }
  return to;
}

/**
 * Department and location transfers take effect at once. An employee transfer waits for the
 * receiver; into another department it first needs that department's manager when approval is
 * on (REQ §3.4, TRF-1). A missing department counts as another department.
 */
export function initialTransferStatus(
  kind: TransferKindCode,
  approvalEnabled: boolean,
  fromDepartmentId: string | null,
  toDepartmentId: string | null,
): TransferStatusCode {
  if (kind !== 'employee') {
    return 'completed';
  }
  const crossesDepartments = fromDepartmentId === null || fromDepartmentId !== toDepartmentId;
  return approvalEnabled && crossesDepartments ? 'pending_approval' : 'pending_acknowledgement';
}

export interface TransferTargetInput {
  readonly toEmployeeId?: string;
  readonly toDepartmentId?: string;
  readonly toLocationId?: string;
}

/** Exactly the one target that matches the kind; anything else is a 400. */
export function transferTarget(kind: TransferKindCode, input: TransferTargetInput): string {
  const targets: Record<TransferKindCode, string | undefined> = {
    employee: input.toEmployeeId,
    department: input.toDepartmentId,
    location: input.toLocationId,
  };
  const given = TRANSFER_KINDS.filter((candidate) => targets[candidate] !== undefined);
  const target = targets[kind];
  if (target === undefined || given.length !== 1) {
    throw badRequest(
      'INVALID_TRANSFER_TARGET',
      `A ${kind} transfer needs exactly one target: the ${kind} to move the asset to`,
    );
  }
  return target;
}

/** Not in the future, and not before the current allocation. Dates are YYYY-MM-DD. */
export function assertTransferDate(
  transferDate: string,
  today: string,
  earliest: string | null,
): void {
  if (transferDate > today) {
    throw badRequest('INVALID_TRANSFER_DATE', 'The transfer date cannot be in the future');
  }
  if (earliest !== null && transferDate < earliest) {
    throw badRequest(
      'INVALID_TRANSFER_DATE',
      'The transfer date cannot be before the asset was allocated to its holder',
    );
  }
}

export function toDbTransferStatus(status: TransferStatusCode): TransferStatus {
  return STATUS_TO_DB[status];
}

export function fromDbTransferStatus(status: TransferStatus): TransferStatusCode {
  const code = TRANSFER_STATUS_CODES.find((candidate) => STATUS_TO_DB[candidate] === status);
  if (code === undefined) {
    throw new Error(`Unknown transfer status ${status}`);
  }
  return code;
}

export function toDbTransferKind(kind: TransferKindCode): TransferKind {
  return KIND_TO_DB[kind];
}

export function fromDbTransferKind(kind: TransferKind): TransferKindCode {
  const code = TRANSFER_KINDS.find((candidate) => KIND_TO_DB[candidate] === kind);
  if (code === undefined) {
    throw new Error(`Unknown transfer kind ${kind}`);
  }
  return code;
}
