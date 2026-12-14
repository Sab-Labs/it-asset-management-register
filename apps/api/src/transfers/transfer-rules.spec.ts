import { AppError } from '../common/app-error';
import {
  assertTransferDate,
  fromDbTransferKind,
  fromDbTransferStatus,
  initialTransferStatus,
  nextTransferStatus,
  toDbTransferKind,
  toDbTransferStatus,
  transferTarget,
  TRANSFER_KINDS,
  TRANSFER_STATUS_CODES,
} from './transfer-rules';
import type { TransferAction, TransferStatusCode } from './transfer-rules';

function failure(action: () => unknown): AppError {
  try {
    action();
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected the rule to fail');
}

describe('nextTransferStatus (TRF-U01)', () => {
  const allowed: [TransferStatusCode, TransferAction, TransferStatusCode][] = [
    ['pending_approval', 'approve', 'pending_acknowledgement'],
    ['pending_approval', 'reject', 'rejected'],
    ['pending_approval', 'cancel', 'cancelled'],
    ['pending_acknowledgement', 'acknowledge', 'completed'],
    ['pending_acknowledgement', 'cancel', 'cancelled'],
  ];

  it.each(allowed)('%s + %s → %s', (from, action, to) => {
    expect(nextTransferStatus(from, action)).toBe(to);
  });

  const actions: TransferAction[] = ['approve', 'reject', 'acknowledge', 'cancel'];
  const refused = TRANSFER_STATUS_CODES.flatMap((from) =>
    actions
      .filter((action) => !allowed.some(([f, a]) => f === from && a === action))
      .map((action): [TransferStatusCode, TransferAction] => [from, action]),
  );

  it.each(refused)('refuses %s + %s with 409', (from, action) => {
    const error = failure(() => nextTransferStatus(from, action));
    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('INVALID_TRANSFER_STATE');
  });
});

describe('initialTransferStatus (TRF-U02)', () => {
  it('waits for acknowledgement when approval is off', () => {
    expect(initialTransferStatus('employee', false, 'd1', 'd2')).toBe('pending_acknowledgement');
  });

  it('waits for acknowledgement within one department even with approval on', () => {
    expect(initialTransferStatus('employee', true, 'd1', 'd1')).toBe('pending_acknowledgement');
  });

  it('needs approval into another department when approval is on', () => {
    expect(initialTransferStatus('employee', true, 'd1', 'd2')).toBe('pending_approval');
    expect(initialTransferStatus('employee', true, null, 'd2')).toBe('pending_approval');
    expect(initialTransferStatus('employee', true, 'd1', null)).toBe('pending_approval');
  });

  it('completes department and location transfers at once', () => {
    expect(initialTransferStatus('department', true, 'd1', 'd2')).toBe('completed');
    expect(initialTransferStatus('location', true, null, null)).toBe('completed');
  });
});

describe('transferTarget (TRF-U03)', () => {
  it.each([
    ['employee', { toEmployeeId: 'e1' }, 'e1'],
    ['department', { toDepartmentId: 'd1' }, 'd1'],
    ['location', { toLocationId: 'l1' }, 'l1'],
  ] as const)('reads the %s target', (kind, target, id) => {
    expect(transferTarget(kind, target)).toBe(id);
  });

  it.each([
    ['employee', {}],
    ['employee', { toDepartmentId: 'd1' }],
    ['employee', { toEmployeeId: 'e1', toLocationId: 'l1' }],
    ['department', { toEmployeeId: 'e1' }],
    ['location', { toLocationId: 'l1', toDepartmentId: 'd1' }],
  ] as const)('refuses %s with %j', (kind, target) => {
    const error = failure(() => transferTarget(kind, target));
    expect(error.getStatus()).toBe(400);
    expect(error.code).toBe('INVALID_TRANSFER_TARGET');
  });
});

describe('assertTransferDate (TRF-U04)', () => {
  it('accepts today and the allocation day', () => {
    expect(() => {
      assertTransferDate('2026-12-14', '2026-12-14', '2026-12-01');
    }).not.toThrow();
    expect(() => {
      assertTransferDate('2026-12-01', '2026-12-14', '2026-12-01');
    }).not.toThrow();
    expect(() => {
      assertTransferDate('2020-01-01', '2026-12-14', null);
    }).not.toThrow();
  });

  it('refuses tomorrow and the day before the allocation', () => {
    for (const [date, earliest] of [
      ['2026-12-15', null],
      ['2026-11-30', '2026-12-01'],
    ] as const) {
      const error = failure(() => {
        assertTransferDate(date, '2026-12-14', earliest);
      });
      expect(error.getStatus()).toBe(400);
      expect(error.code).toBe('INVALID_TRANSFER_DATE');
    }
  });
});

describe('database mappings', () => {
  it('maps every status and kind both ways', () => {
    for (const status of TRANSFER_STATUS_CODES) {
      expect(fromDbTransferStatus(toDbTransferStatus(status))).toBe(status);
    }
    for (const kind of TRANSFER_KINDS) {
      expect(fromDbTransferKind(toDbTransferKind(kind))).toBe(kind);
    }
  });
});
