import type { ApiErrorBody } from './api-types';

/** Plain-language messages for the API's stable error codes. Unknown codes use the API's message. */
const MESSAGES: Readonly<Record<string, string>> = {
  INVALID_CREDENTIALS: 'The email or password is incorrect, or the account cannot sign in.',
  INVALID_CURRENT_PASSWORD: 'The current password is incorrect.',
  WEAK_PASSWORD: 'Choose a password of 12 to 128 characters that is not a common password.',
  PASSWORD_UNCHANGED: 'The new password must differ from the current one.',
  PASSWORD_CHANGE_REQUIRED: 'Change your password before continuing.',
  STALE_UPDATE: 'Someone else changed this record. Reload the page and try again.',
  EMAIL_TAKEN: 'Another account already uses this email.',
  CODE_TAKEN: 'Another record already uses this code.',
  NAME_TAKEN: 'Another record already uses this name.',
  FORBIDDEN: 'You do not have permission to do this.',
  RATE_LIMITED: 'Too many attempts. Wait a minute and try again.',
  VALIDATION_FAILED: 'Some fields are not valid.',
  INVALID_CURRENCY: 'Choose a currency from the list.',
  INVALID_TIME_ZONE: 'Choose a time zone from the list.',
  INVALID_REMINDER_DAYS: 'Each warranty reminder day may appear only once.',
  CURRENCY_IN_USE: 'The currency cannot change once assets have purchase costs recorded in it.',
  FILE_REQUIRED: 'Choose a file to upload.',
  UNSUPPORTED_FILE: 'Upload a PDF, PNG or JPEG file: PDFs up to 10 MB, images up to 5 MB.',
  TOO_MANY_DOCUMENTS: 'This asset already has 50 documents. Remove one before adding another.',
  FILE_REJECTED: 'The file was rejected by the malware scan and was not stored.',
  DOCUMENT_NOT_AVAILABLE:
    'This document is waiting for its malware scan and cannot be downloaded yet.',
  PAYLOAD_TOO_LARGE: 'The file is too large. Files may be at most 10 MB.',
  EXPORT_TOO_LARGE: 'Too many assets to export at once. Narrow the filters and try again.',
  SERIAL_TAKEN: 'Another asset already has this serial number.',
  INVALID_CATEGORY: 'Choose an active asset category.',
  INVALID_LOCATION: 'Choose an active location.',
  INVALID_DEPARTMENT: 'Choose an active department.',
  INVALID_WARRANTY_DATES: 'The warranty cannot end before it starts.',
  INVALID_CONTRACT_DATES: 'The contract cannot end before it starts.',
  MAINTENANCE_OPEN:
    'This asset already has an open maintenance request. Follow that request instead.',
  MAINTENANCE_IN_PROGRESS:
    'This asset is being repaired. Wait until the maintenance request is completed or cancelled.',
  INVALID_MAINTENANCE_STATE:
    'This maintenance request has moved on. Reload the page to see its current state.',
  ASSET_NOT_SERVICEABLE: 'This asset cannot be sent for maintenance in its current status.',
  ASSET_HELD: 'Someone holds this asset. Process its return before retiring it.',
  ASSET_RETIRED: 'This asset is retired and can no longer be changed.',
  INVALID_RESIDUAL_VALUE: 'The residual value needs a purchase cost and may not be more than it.',
  INVALID_RETIREMENT_DATE: 'The retirement date cannot be in the future.',
  INVALID_DISPOSAL_DATE: 'The disposal date must be between the retirement date and today.',
  INVALID_TECHNICIAN: 'Choose an active user who works on maintenance requests.',
  INVALID_COMPLETION_DATE: 'The completion date cannot be before work started or in the future.',
  AMC_OVERLAP: 'This contract overlaps another AMC contract for the same asset. Change the dates.',
  INVALID_CUSTOM_VALUES:
    "Check the category's extra fields: a required one may be empty or a value has the wrong type.",
  INVALID_STATUS_TRANSITION:
    'This status change is not allowed for the asset in its current status.',
  ASSET_NOT_AVAILABLE: 'This asset is no longer available. Reload the page to see who holds it.',
  INVALID_ASSET: 'The asset no longer exists.',
  INVALID_EMPLOYEE: 'Choose an existing employee.',
  EMPLOYEE_INACTIVE: 'Only an active employee can receive an asset or a licence seat.',
  CATEGORY_INACTIVE: "The asset's category is inactive, so it cannot be allocated.",
  INVALID_ALLOCATION_DATE:
    'The allocation date cannot be in the future or before the purchase date.',
  NO_APPROVER:
    "Approval is on, and nobody in this employee's department can approve. Give the department an active Department Manager first.",
  SELF_ALLOCATION: 'You cannot allocate an asset or a licence seat to yourself.',
  SELF_APPROVAL: 'You cannot decide on an allocation or transfer made to you.',
  SELF_TRANSFER: 'You cannot transfer an asset to yourself.',
  ASSET_NOT_HELD: 'Only an asset someone holds can move to another employee.',
  SAME_HOLDER: 'This employee already holds the asset.',
  TRANSFER_FOLLOWS_HOLDER:
    "A held asset belongs to its holder's department. Transfer it to another employee instead.",
  SAME_DEPARTMENT: 'The asset is already in this department.',
  SAME_LOCATION: 'The asset is already at this location.',
  TRANSFER_PENDING:
    'This asset already has a transfer waiting. Finish or cancel that transfer first.',
  INVALID_TRANSFER_TARGET: 'Choose where the asset should go.',
  INVALID_TRANSFER_DATE:
    'The transfer date cannot be in the future or before the asset was allocated to its holder.',
  INVALID_TRANSFER_STATE:
    'This transfer has changed since you opened it. Reload the page to see where it stands.',
  INVALID_ASSIGNMENT: 'That allocation no longer exists. Reload the page.',
  ASSIGNMENT_NOT_ACTIVE:
    'Only an active allocation can be returned. Reload the page to see where it stands.',
  INVALID_RETURN_DATE: 'The return date cannot be in the future or before the allocation date.',
  SELF_RETURN: 'You cannot process or inspect the return of an asset you held.',
  NOTES_REQUIRED: 'Say what is known when marking the asset lost.',
  INVALID_RETURN_STATE: 'This return has already been inspected. Reload the page.',
  ALREADY_ACKNOWLEDGED: 'You have already acknowledged this return.',
  INVALID_ASSIGNMENT_STATE:
    'This allocation has changed since you opened it. Reload the page to see where it stands.',
  SERVICE_UNAVAILABLE: 'The service could not be reached. Check your connection and try again.',
  TIMEOUT: 'The service took too long to answer. Try again.',
  EMPLOYEE_HOLDS_ASSETS:
    'This employee holds or is about to receive assets. Return or cancel them first.',
  EMPLOYEE_HOLDS_LICENSES: 'This employee holds software licence seats. Release them first.',
  INVALID_LICENSE_DATES:
    'A subscription needs an expiry date that is not before its start; a perpetual licence has none.',
  LICENSE_CLOSED: 'This licence is closed. Reopen it first.',
  LICENSE_EXPIRED: 'This licence has expired. Change its expiry date first.',
  NO_SEATS_FREE: 'Every seat on this licence is in use.',
  SEAT_ALREADY_HELD: 'This employee already holds a seat on this licence.',
  SEAT_ALREADY_RELEASED: 'This seat has already been released. Reload the page.',
  SEATS_IN_USE: 'Seats on this licence are still in use. Release seats first.',
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly traceId: string | undefined;
  readonly details: readonly string[];

  /** fallbackCode names a failure the client saw itself, when there is no API body (CC-03). */
  constructor(
    status: number,
    body: ApiErrorBody | undefined,
    fallbackCode = 'UNEXPECTED_RESPONSE',
  ) {
    super(body === undefined ? 'The request failed.' : body.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = body?.code ?? fallbackCode;
    this.traceId = body?.traceId;
    this.details = body?.details ?? [];
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Reads the API error contract, or returns undefined for anything else. */
export function parseErrorBody(value: unknown): ApiErrorBody | undefined {
  if (!isRecord(value)) return undefined;
  const { code, message, traceId, details } = value;
  if (typeof code !== 'string' || typeof message !== 'string' || typeof traceId !== 'string') {
    return undefined;
  }
  const detailList =
    Array.isArray(details) && details.every((item) => typeof item === 'string')
      ? details.filter((item): item is string => typeof item === 'string')
      : undefined;
  return detailList === undefined
    ? { code, message, traceId }
    : { code, message, traceId, details: detailList };
}

/**
 * The ApiError for a call that got no answer: TIMEOUT when its time limit ran out, otherwise
 * SERVICE_UNAVAILABLE (the network or the API is down).
 */
export function unreachable(thrown: unknown): ApiError {
  return thrown instanceof DOMException && thrown.name === 'TimeoutError'
    ? new ApiError(504, undefined, 'TIMEOUT')
    : new ApiError(503, undefined, 'SERVICE_UNAVAILABLE');
}

/**
 * Reads an API reply: the parsed JSON, or an ApiError when the reply is not JSON, so a proxy's
 * error page never surfaces as a raw parse error (CC-03).
 */
export function parseReply(status: number, text: string): { readonly value: unknown } | ApiError {
  if (text === '') return { value: undefined };
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return new ApiError(status >= 400 ? status : 502, undefined);
  }
}

/** A message safe to show: never a stack trace, only the mapped text and a reference id. */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return 'The service could not be reached. Check your connection and try again.';
  }
  const known = MESSAGES[error.code];
  const base = known ?? (error.status >= 500 ? 'Something went wrong on our side.' : error.message);
  const detail =
    error.code === 'VALIDATION_FAILED' && error.details.length > 0
      ? ` ${error.details.join(' ')}`
      : '';
  const reference =
    error.status >= 500 && error.traceId !== undefined ? ` Reference: ${error.traceId}.` : '';
  return `${base}${detail}${reference}`;
}
