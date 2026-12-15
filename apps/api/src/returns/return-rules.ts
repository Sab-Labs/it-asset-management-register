import { badRequest } from '../common/app-error';
import type { AssetStatusCode } from '../assets/asset-rules';
import type { InspectionOutcome, ReturnStatus } from '../generated/prisma/enums';

/** RET-1: a return waits for inspection, then is completed. */
export const RETURN_STATUS_CODES = ['pending_inspection', 'completed'] as const;
export type ReturnStatusCode = (typeof RETURN_STATUS_CODES)[number];

/** RET-4: the inspection decides where the asset goes next (BR-20). */
export const INSPECTION_OUTCOMES = ['available', 'maintenance', 'lost'] as const;
export type InspectionOutcomeCode = (typeof INSPECTION_OUTCOMES)[number];

/** RTR-1: retirement can also close a waiting return; that outcome is never chosen by an inspector. */
export type RecordedOutcomeCode = InspectionOutcomeCode | 'retired';

const STATUS_TO_DB: Readonly<Record<ReturnStatusCode, ReturnStatus>> = {
  pending_inspection: 'PENDING_INSPECTION',
  completed: 'COMPLETED',
};

const OUTCOME_TO_DB: Readonly<Record<InspectionOutcomeCode, InspectionOutcome>> = {
  available: 'AVAILABLE',
  maintenance: 'MAINTENANCE',
  lost: 'LOST',
};

const STATUS_FROM_DB: Readonly<Record<ReturnStatus, ReturnStatusCode>> = {
  PENDING_INSPECTION: 'pending_inspection',
  COMPLETED: 'completed',
};

const OUTCOME_FROM_DB: Readonly<Record<InspectionOutcome, RecordedOutcomeCode>> = {
  AVAILABLE: 'available',
  MAINTENANCE: 'maintenance',
  LOST: 'lost',
  RETIRED: 'retired',
};

export function toDbReturnStatus(status: ReturnStatusCode): ReturnStatus {
  return STATUS_TO_DB[status];
}

export function fromDbReturnStatus(status: ReturnStatus): ReturnStatusCode {
  return STATUS_FROM_DB[status];
}

export function toDbOutcome(outcome: InspectionOutcomeCode): InspectionOutcome {
  return OUTCOME_TO_DB[outcome];
}

export function fromDbOutcome(outcome: InspectionOutcome): RecordedOutcomeCode {
  return OUTCOME_FROM_DB[outcome];
}

/** Each outcome is also the name of the asset status it leads to. */
export function assetStatusForOutcome(outcome: InspectionOutcomeCode): AssetStatusCode {
  return outcome;
}

/** RET-4: a lost asset is always explained. */
export function assertInspection(outcome: InspectionOutcomeCode, notes: string | null): void {
  if (outcome === 'lost' && notes === null) {
    throw badRequest('NOTES_REQUIRED', 'Say what is known when marking a returned asset lost');
  }
}

/** RET-2: not in the future, and not before the allocation. Dates are YYYY-MM-DD. */
export function assertReturnDate(returnedOn: string, today: string, allocatedOn: string): void {
  if (returnedOn > today) {
    throw badRequest('INVALID_RETURN_DATE', 'The return date cannot be in the future');
  }
  if (returnedOn < allocatedOn) {
    throw badRequest('INVALID_RETURN_DATE', 'The return date cannot be before the allocation');
  }
}
