import { badRequest, conflict } from '../common/app-error';
import type { AssetStatusCode } from '../assets/asset-rules';
import type { DisposalMethod } from '../generated/prisma/enums';

/** RTR-2: how a retired asset left the organization (BR-35). */
export const DISPOSAL_METHODS = [
  'sold',
  'donated',
  'recycled',
  'scrapped',
  'returned_to_vendor',
  'other',
] as const;
export type DisposalMethodCode = (typeof DISPOSAL_METHODS)[number];

const METHOD_TO_DB: Readonly<Record<DisposalMethodCode, DisposalMethod>> = {
  sold: 'SOLD',
  donated: 'DONATED',
  recycled: 'RECYCLED',
  scrapped: 'SCRAPPED',
  returned_to_vendor: 'RETURNED_TO_VENDOR',
  other: 'OTHER',
};

const METHOD_FROM_DB: Readonly<Record<DisposalMethod, DisposalMethodCode>> = {
  SOLD: 'sold',
  DONATED: 'donated',
  RECYCLED: 'recycled',
  SCRAPPED: 'scrapped',
  RETURNED_TO_VENDOR: 'returned_to_vendor',
  OTHER: 'other',
};

export function toDbDisposalMethod(method: DisposalMethodCode | null): DisposalMethod | null {
  return method === null ? null : METHOD_TO_DB[method];
}

export function fromDbDisposalMethod(method: DisposalMethod | null): DisposalMethodCode | null {
  return method === null ? null : METHOD_FROM_DB[method];
}

/** RTR-4: the lifecycle stages of REQ Module 11, in order. */
export const LIFECYCLE_STAGES = [
  'procurement',
  'registration',
  'available',
  'allocation',
  'active_usage',
  'maintenance',
  'return',
  'reallocation',
  'retirement',
] as const;
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];

export interface LifecycleEvent {
  readonly fromStatus: AssetStatusCode | null;
  readonly toStatus: AssetStatusCode;
  readonly at: Date;
}

export interface LifecycleInput {
  readonly purchaseDate: Date | null;
  readonly registeredAt: Date;
  readonly events: readonly LifecycleEvent[];
}

export interface StageReached {
  readonly stage: LifecycleStage;
  readonly reachedAt: Date | null;
}

/**
 * FUN-22, BR-36: an asset someone holds must come back first; a retired asset
 * cannot be retired again.
 */
export function assertRetirable(status: AssetStatusCode): void {
  if (status === 'reserved' || status === 'assigned') {
    throw conflict('ASSET_HELD', 'Return the asset before retiring it');
  }
  if (status === 'retired') {
    throw conflict('ASSET_RETIRED', 'The asset is already retired');
  }
}

/** Dates are compared as ISO calendar days (YYYY-MM-DD), so string order is date order. */
export function assertRetirementDate(retirementDate: string, today: string): void {
  if (retirementDate > today) {
    throw badRequest('INVALID_RETIREMENT_DATE', 'The retirement date cannot be in the future');
  }
}

export function assertDisposalDate(
  disposalDate: string | null,
  retirementDate: string,
  today: string,
): void {
  if (disposalDate === null) {
    return;
  }
  if (disposalDate < retirementDate || disposalDate > today) {
    throw badRequest(
      'INVALID_DISPOSAL_DATE',
      'The disposal date must be between the retirement date and today',
    );
  }
}

const isAllocation = (event: LifecycleEvent): boolean =>
  event.fromStatus === 'available' &&
  (event.toStatus === 'reserved' || event.toStatus === 'assigned');

/** RTR-4: derive when each stage was first reached from the asset's status history. */
export function lifecycleStages(input: LifecycleInput): readonly StageReached[] {
  const firstInto = (status: AssetStatusCode): Date | null =>
    input.events.find((event) => event.toStatus === status)?.at ?? null;
  const allocation = input.events.find(isAllocation)?.at ?? null;
  const returned = firstInto('pending_inspection');
  const reallocation =
    returned === null
      ? null
      : (input.events.find((event) => isAllocation(event) && event.at > returned)?.at ?? null);
  const reached: Readonly<Record<LifecycleStage, Date | null>> = {
    procurement: input.purchaseDate,
    registration: input.registeredAt,
    available: firstInto('available'),
    allocation,
    active_usage: firstInto('assigned'),
    maintenance: firstInto('maintenance'),
    return: returned,
    reallocation,
    retirement: firstInto('retired'),
  };
  return LIFECYCLE_STAGES.map((stage) => ({ stage, reachedAt: reached[stage] }));
}

const CURRENT_STAGE: Readonly<Record<AssetStatusCode, LifecycleStage | null>> = {
  available: 'available',
  reserved: 'allocation',
  assigned: 'active_usage',
  pending_inspection: 'return',
  maintenance: 'maintenance',
  retired: 'retirement',
  lost: null,
};

/** Lost is outside the lifecycle stages, so it has none. */
export function currentStage(status: AssetStatusCode): LifecycleStage | null {
  return CURRENT_STAGE[status];
}
