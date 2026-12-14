import { AppError } from '../common/app-error';
import type { AuthContext } from '../common/app-request';
import {
  MAINTENANCE_ACTIONS,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_STATUS_CODES,
  assertCompletionDate,
  canCancel,
  canRaiseForAnyAsset,
  canSeeDocuments,
  canWork,
  fromDbMaintenancePriority,
  fromDbMaintenanceStatus,
  isOpenMaintenanceStatus,
  nextMaintenanceStatus,
  priorStatusOnStart,
  restoredAssetStatus,
  toDbMaintenancePriority,
  toDbMaintenanceStatus,
} from './maintenance-rules';
import type { MaintenanceAction, MaintenanceStatusCode } from './maintenance-rules';

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('expected an error');
}

function codeOf(error: unknown): unknown {
  return error instanceof AppError ? error.code : undefined;
}

function auth(permissions: string[], userId = 'user-1'): AuthContext {
  return {
    userId,
    email: 'caller@example.test',
    roleCodes: [],
    mustChangePassword: false,
    permissions: new Set(permissions),
    employeeId: undefined,
    departmentId: undefined,
  };
}

describe('nextMaintenanceStatus (MNR-U01)', () => {
  const allowed: Record<
    MaintenanceAction,
    Partial<Record<MaintenanceStatusCode, MaintenanceStatusCode>>
  > = {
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

  const pairs = MAINTENANCE_ACTIONS.flatMap((action) =>
    MAINTENANCE_STATUS_CODES.map((from) => [action, from] as const),
  );

  it.each(pairs)('%s from %s', (action, from) => {
    const to = allowed[action][from];
    if (to === undefined) {
      expect(codeOf(thrown(() => nextMaintenanceStatus(from, action)))).toBe(
        'INVALID_MAINTENANCE_STATE',
      );
    } else {
      expect(nextMaintenanceStatus(from, action)).toBe(to);
    }
  });

  it('treats the first four statuses as open and the last two as closed', () => {
    expect(MAINTENANCE_STATUS_CODES.filter((status) => isOpenMaintenanceStatus(status))).toEqual([
      'open',
      'assigned',
      'in_progress',
      'pending_parts',
    ]);
  });
});

describe('priorStatusOnStart (MNR-U02, MNR-U04)', () => {
  it.each(['available', 'assigned', 'maintenance'] as const)('records %s', (status) => {
    expect(priorStatusOnStart(status)).toBe(status);
  });

  it.each(['reserved', 'pending_inspection', 'lost', 'retired'] as const)(
    'refuses a %s asset',
    (status) => {
      expect(codeOf(thrown(() => priorStatusOnStart(status)))).toBe('ASSET_NOT_SERVICEABLE');
    },
  );
});

describe('restoredAssetStatus (MNR-U02, MNR-U03)', () => {
  it.each([
    ['available', 'complete', false, 'available'],
    ['available', 'cancel', false, 'available'],
    ['assigned', 'complete', true, 'assigned'],
    ['assigned', 'complete', false, 'available'],
    ['assigned', 'cancel', true, 'assigned'],
    ['assigned', 'cancel', false, 'available'],
    ['maintenance', 'complete', false, 'available'],
    ['maintenance', 'complete', true, 'assigned'],
    ['maintenance', 'cancel', false, 'maintenance'],
    ['maintenance', 'cancel', true, 'maintenance'],
  ] as const)('prior %s, %s, active assignment %s → %s', (prior, outcome, active, expected) => {
    expect(restoredAssetStatus(prior, outcome, active)).toBe(expected);
  });
});

describe('assertCompletionDate (MNR-A09)', () => {
  it('accepts the start date, a later date and today', () => {
    expect(() => {
      assertCompletionDate('2026-12-10', '2026-12-10', '2026-12-14');
    }).not.toThrow();
    expect(() => {
      assertCompletionDate('2026-12-14', '2026-12-10', '2026-12-14');
    }).not.toThrow();
  });

  it('refuses a date before the start or in the future', () => {
    expect(
      codeOf(
        thrown(() => {
          assertCompletionDate('2026-12-09', '2026-12-10', '2026-12-14');
        }),
      ),
    ).toBe('INVALID_COMPLETION_DATE');
    expect(
      codeOf(
        thrown(() => {
          assertCompletionDate('2026-12-15', '2026-12-10', '2026-12-14');
        }),
      ),
    ).toBe('INVALID_COMPLETION_DATE');
  });
});

describe('who may act (MNR-U06, MNR-U07)', () => {
  const ticket = { raisedById: 'requester', assignedToId: 'tech-1' };

  it('lets a manager work on any ticket, and a technician only on their own', () => {
    expect(canWork(auth(['maintenance.manage'], 'someone'), ticket)).toBe(true);
    expect(canWork(auth(['maintenance.work'], 'tech-1'), ticket)).toBe(true);
    expect(canWork(auth(['maintenance.work'], 'tech-2'), ticket)).toBe(false);
    expect(canWork(auth(['maintenance.request'], 'tech-1'), ticket)).toBe(false);
    expect(canWork(auth(['maintenance.work'], 'tech-1'), { ...ticket, assignedToId: null })).toBe(
      false,
    );
  });

  it('lets a manager cancel any open ticket, and the requester only while it is Open', () => {
    expect(canCancel(auth(['maintenance.manage'], 'someone'), ticket, 'in_progress')).toBe(true);
    expect(canCancel(auth(['maintenance.request'], 'requester'), ticket, 'open')).toBe(true);
    expect(canCancel(auth(['maintenance.request'], 'requester'), ticket, 'assigned')).toBe(false);
    expect(canCancel(auth(['maintenance.work'], 'tech-1'), ticket, 'open')).toBe(false);
  });

  it('lets managers and technicians raise for any asset, others only for held ones', () => {
    expect(canRaiseForAnyAsset(auth(['maintenance.manage']))).toBe(true);
    expect(canRaiseForAnyAsset(auth(['maintenance.work']))).toBe(true);
    expect(canRaiseForAnyAsset(auth(['maintenance.request']))).toBe(false);
  });

  it('shows documents to readers and the assignee, never to the requester alone', () => {
    expect(canSeeDocuments(auth(['maintenance.read']), ticket)).toBe(true);
    expect(canSeeDocuments(auth(['maintenance.read.department']), ticket)).toBe(true);
    expect(canSeeDocuments(auth(['maintenance.request'], 'tech-1'), ticket)).toBe(true);
    expect(canSeeDocuments(auth(['maintenance.request'], 'requester'), ticket)).toBe(false);
  });
});

describe('database mappings', () => {
  it('maps every status and priority both ways', () => {
    for (const status of MAINTENANCE_STATUS_CODES) {
      expect(fromDbMaintenanceStatus(toDbMaintenanceStatus(status))).toBe(status);
    }
    for (const priority of MAINTENANCE_PRIORITIES) {
      expect(fromDbMaintenancePriority(toDbMaintenancePriority(priority))).toBe(priority);
    }
  });
});
