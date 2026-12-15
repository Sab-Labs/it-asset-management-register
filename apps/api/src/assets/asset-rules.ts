import { badRequest, conflict } from '../common/app-error';
import type { AssetCondition, AssetStatus } from '../generated/prisma/enums';

/** The values the API speaks; the database enums are their upper-case forms. */
export const ASSET_CONDITIONS = ['new', 'good', 'fair', 'damaged'] as const;
export type AssetConditionCode = (typeof ASSET_CONDITIONS)[number];

/** FUN-11: the REQ statuses plus Reserved and Pending Inspection, used from M4 onwards. */
export const ASSET_STATUSES = [
  'available',
  'reserved',
  'assigned',
  'pending_inspection',
  'maintenance',
  'retired',
  'lost',
] as const;
export type AssetStatusCode = (typeof ASSET_STATUSES)[number];

const STATUS_TO_DB: Readonly<Record<AssetStatusCode, AssetStatus>> = {
  available: 'AVAILABLE',
  reserved: 'RESERVED',
  assigned: 'ASSIGNED',
  pending_inspection: 'PENDING_INSPECTION',
  maintenance: 'MAINTENANCE',
  retired: 'RETIRED',
  lost: 'LOST',
};

const CONDITION_TO_DB: Readonly<Record<AssetConditionCode, AssetCondition>> = {
  new: 'NEW',
  good: 'GOOD',
  fair: 'FAIR',
  damaged: 'DAMAGED',
};

export function toDbStatus(status: AssetStatusCode): AssetStatus {
  return STATUS_TO_DB[status];
}

export function fromDbStatus(status: AssetStatus): AssetStatusCode {
  const code = ASSET_STATUSES.find((candidate) => STATUS_TO_DB[candidate] === status);
  if (code === undefined) {
    throw new Error(`Unknown asset status ${status}`);
  }
  return code;
}

export function toDbCondition(condition: AssetConditionCode): AssetCondition {
  return CONDITION_TO_DB[condition];
}

export function fromDbCondition(condition: AssetCondition): AssetConditionCode {
  const code = ASSET_CONDITIONS.find((candidate) => CONDITION_TO_DB[candidate] === condition);
  if (code === undefined) {
    throw new Error(`Unknown asset condition ${condition}`);
  }
  return code;
}

const TAG_SEQUENCE_DIGITS = 6;

/** FUN-17: PREFIX-CATEGORY-NNNNNN. Past six digits the number simply grows. */
export function formatAssetTag(prefix: string, categoryCode: string, sequence: number): string {
  return `${prefix}-${categoryCode}-${String(sequence).padStart(TAG_SEQUENCE_DIGITS, '0')}`;
}

/**
 * The manual status changes M2a allows. Every other change belongs to a workflow (allocation,
 * return, maintenance, retirement) in a later module, with its own checks.
 */
const MANUAL_TRANSITIONS: readonly (readonly [AssetStatusCode, AssetStatusCode])[] = [
  ['available', 'lost'],
  ['lost', 'available'],
];

export function canChangeStatus(from: AssetStatusCode, to: AssetStatusCode): boolean {
  return MANUAL_TRANSITIONS.some(([start, end]) => start === from && end === to);
}

/** Up to 12 whole digits and 2 decimals, no sign or exponent: what numeric(14,2) holds. */
export const COST_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

export function isValidCost(text: string): boolean {
  return COST_PATTERN.test(text);
}

/** Dates are calendar days (YYYY-MM-DD), so plain string comparison orders them correctly. */
export function assertWarrantyDates(start: string | null, end: string | null): void {
  if (start !== null && end !== null && end < start) {
    throw badRequest('INVALID_WARRANTY_DATES', 'The warranty cannot end before it starts.');
  }
}

/** RTR-3, BR-34: a retired asset keeps its history but takes no further changes. */
export function assertNotRetired(status: AssetStatus): void {
  if (status === 'RETIRED') {
    throw conflict('ASSET_RETIRED', 'This asset is retired and can no longer be changed');
  }
}
