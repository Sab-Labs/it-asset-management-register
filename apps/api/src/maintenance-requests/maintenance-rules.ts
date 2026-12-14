import { badRequest, conflict } from '../common/app-error';
import type { AuthContext } from '../common/app-request';
import type { AssetStatusCode } from '../assets/asset-rules';
import type { MaintenancePriority, MaintenanceStatus } from '../generated/prisma/enums';

export const MAINTENANCE_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export type MaintenancePriorityCode = (typeof MAINTENANCE_PRIORITIES)[number];

/** The first four are open: at most one per asset (`uq_asset_maintenance_requests_open_asset`). */
export const MAINTENANCE_STATUS_CODES = [
  'open',
  'assigned',
  'in_progress',
  'pending_parts',
  'completed',
  'cancelled',
] as const;
export type MaintenanceStatusCode = (typeof MAINTENANCE_STATUS_CODES)[number];

export const MAINTENANCE_ACTIONS = [
  'assign',
  'start',
  'pause',
  'resume',
  'complete',
  'cancel',
] as const;
export type MaintenanceAction = (typeof MAINTENANCE_ACTIONS)[number];

export const OPEN_MAINTENANCE_STATUSES: MaintenanceStatus[] = [
  'OPEN',
  'ASSIGNED',
  'IN_PROGRESS',
  'PENDING_PARTS',
];

/** While work is under way, other workflows must not move the asset (MNT-3). */
export const IN_REPAIR_STATUSES: MaintenanceStatus[] = ['IN_PROGRESS', 'PENDING_PARTS'];

/** The asset statuses a request may be raised for and work may start on (MNT-2). */
export type ServiceableStatus = 'available' | 'assigned' | 'maintenance';
const SERVICEABLE: readonly AssetStatusCode[] = ['available', 'assigned', 'maintenance'];

const TRANSITIONS: Readonly<
  Record<MaintenanceAction, Partial<Record<MaintenanceStatusCode, MaintenanceStatusCode>>>
> = {
  // Reassigning keeps the status (MNT-6).
  assign: {
    open: 'assigned',
    assigned: 'assigned',
    in_progress: 'in_progress',
    pending_parts: 'pending_parts',
  },
  start: { assigned: 'in_progress' },
  pause: { in_progress: 'pending_parts' },
  resume: { pending_parts: 'in_progress' },
  complete: { in_progress: 'completed' },
  cancel: {
    open: 'cancelled',
    assigned: 'cancelled',
    in_progress: 'cancelled',
    pending_parts: 'cancelled',
  },
};

const PAST_TENSE: Readonly<Record<MaintenanceAction, string>> = {
  assign: 'assigned',
  start: 'started',
  pause: 'paused',
  resume: 'resumed',
  complete: 'completed',
  cancel: 'cancelled',
};

const STATUS_TO_DB: Readonly<Record<MaintenanceStatusCode, MaintenanceStatus>> = {
  open: 'OPEN',
  assigned: 'ASSIGNED',
  in_progress: 'IN_PROGRESS',
  pending_parts: 'PENDING_PARTS',
  completed: 'COMPLETED',
  cancelled: 'CANCELLED',
};

const PRIORITY_TO_DB: Readonly<Record<MaintenancePriorityCode, MaintenancePriority>> = {
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH',
  critical: 'CRITICAL',
};

/** The status an action leads to; any other combination is a 409 (BR-29, T106). */
export function nextMaintenanceStatus(
  from: MaintenanceStatusCode,
  action: MaintenanceAction,
): MaintenanceStatusCode {
  const to = TRANSITIONS[action][from];
  if (to === undefined) {
    throw conflict(
      'INVALID_MAINTENANCE_STATE',
      `This request is ${from.replace(/_/g, ' ')}, so it cannot be ${PAST_TENSE[action]}`,
    );
  }
  return to;
}

export function isOpenMaintenanceStatus(status: MaintenanceStatusCode): boolean {
  return OPEN_MAINTENANCE_STATUSES.includes(STATUS_TO_DB[status]);
}

function isServiceable(status: AssetStatusCode): status is ServiceableStatus {
  return SERVICEABLE.includes(status);
}

/** The status recorded when work starts; only a serviceable asset can go into repair. */
export function assertServiceable(status: AssetStatusCode): ServiceableStatus {
  if (!isServiceable(status)) {
    throw conflict(
      'ASSET_NOT_SERVICEABLE',
      `This asset is ${status.replace(/_/g, ' ')}, so it cannot be sent for maintenance`,
    );
  }
  return status;
}

export function priorStatusOnStart(status: AssetStatusCode): ServiceableStatus {
  return assertServiceable(status);
}

/**
 * MNT-2: the asset status after the request ends. Assigned comes back only while the holder's
 * assignment is still active. An asset that was already in Maintenance (from a return inspection)
 * becomes usable after a repair, but stays in Maintenance when the request is cancelled.
 */
export function restoredAssetStatus(
  prior: ServiceableStatus,
  outcome: 'complete' | 'cancel',
  hasActiveAssignment: boolean,
): ServiceableStatus {
  if (prior === 'maintenance' && outcome === 'cancel') {
    return 'maintenance';
  }
  if (prior === 'available') {
    return 'available';
  }
  return hasActiveAssignment ? 'assigned' : 'available';
}

/** Not before work started and not in the future. Dates are YYYY-MM-DD. */
export function assertCompletionDate(
  completionDate: string,
  startDate: string,
  today: string,
): void {
  if (completionDate < startDate) {
    throw badRequest(
      'INVALID_COMPLETION_DATE',
      'The completion date cannot be before work started',
    );
  }
  if (completionDate > today) {
    throw badRequest('INVALID_COMPLETION_DATE', 'The completion date cannot be in the future');
  }
}

export interface MaintenanceParties {
  readonly raisedById: string;
  readonly assignedToId: string | null;
}

/** BR-31: a manager works on any ticket; a technician only on the ones assigned to them. */
export function canWork(auth: AuthContext, ticket: MaintenanceParties): boolean {
  if (auth.permissions.has('maintenance.manage')) {
    return true;
  }
  return auth.permissions.has('maintenance.work') && ticket.assignedToId === auth.userId;
}

/** MNT-6: a manager cancels any open ticket; the requester only while nobody has it yet. */
export function canCancel(
  auth: AuthContext,
  ticket: MaintenanceParties,
  status: MaintenanceStatusCode,
): boolean {
  if (auth.permissions.has('maintenance.manage')) {
    return true;
  }
  return status === 'open' && ticket.raisedById === auth.userId;
}

/** MNT-5: managers and technicians raise for any serviceable asset; others for held ones. */
export function canRaiseForAnyAsset(auth: AuthContext): boolean {
  return auth.permissions.has('maintenance.manage') || auth.permissions.has('maintenance.work');
}

/**
 * MNT-6: service reports and invoices are for the people who run or read the queue, and for the
 * assigned technician; the scope check has already run. A requester alone does not see them.
 */
export function canSeeDocuments(auth: AuthContext, ticket: MaintenanceParties): boolean {
  return (
    auth.permissions.has('maintenance.read') ||
    auth.permissions.has('maintenance.read.department') ||
    ticket.assignedToId === auth.userId
  );
}

export function toDbMaintenanceStatus(status: MaintenanceStatusCode): MaintenanceStatus {
  return STATUS_TO_DB[status];
}

export function fromDbMaintenanceStatus(status: MaintenanceStatus): MaintenanceStatusCode {
  const code = MAINTENANCE_STATUS_CODES.find((candidate) => STATUS_TO_DB[candidate] === status);
  if (code === undefined) {
    throw new Error(`Unknown maintenance status ${status}`);
  }
  return code;
}

export function toDbMaintenancePriority(priority: MaintenancePriorityCode): MaintenancePriority {
  return PRIORITY_TO_DB[priority];
}

export function fromDbMaintenancePriority(priority: MaintenancePriority): MaintenancePriorityCode {
  const code = MAINTENANCE_PRIORITIES.find((candidate) => PRIORITY_TO_DB[candidate] === priority);
  if (code === undefined) {
    throw new Error(`Unknown maintenance priority ${priority}`);
  }
  return code;
}
