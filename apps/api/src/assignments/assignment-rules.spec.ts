import {
  ASSIGNMENT_STATUS_CODES,
  assertAllocationDate,
  assetStatusAfter,
  fromDbAssignmentStatus,
  initialAssignmentStatus,
  isOpenAssignment,
  nextAssignmentStatus,
  toDbAssignmentStatus,
  todayInTimeZone,
} from './assignment-rules';
import type { AssignmentAction, AssignmentStatusCode } from './assignment-rules';

function thrown(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the action to throw');
}

describe('assignment state machine (ALC-1)', () => {
  const allowed: [AssignmentStatusCode, AssignmentAction, AssignmentStatusCode][] = [
    ['pending_approval', 'approve', 'pending_acknowledgement'],
    ['pending_approval', 'reject', 'rejected'],
    ['pending_approval', 'cancel', 'cancelled'],
    ['pending_acknowledgement', 'acknowledge', 'active'],
    ['pending_acknowledgement', 'cancel', 'cancelled'],
  ];

  it.each(allowed)('allows %s --%s--> %s', (from, action, to) => {
    expect(nextAssignmentStatus(from, action)).toBe(to);
  });

  const actions: AssignmentAction[] = ['approve', 'reject', 'acknowledge', 'cancel'];
  const refused = ASSIGNMENT_STATUS_CODES.flatMap((from) =>
    actions
      .filter((action) => !allowed.some(([f, a]) => f === from && a === action))
      .map((action) => [from, action] as const),
  );

  it.each(refused)('refuses %s --%s-->', (from, action) => {
    expect(thrown(() => nextAssignmentStatus(from, action))).toMatchObject({
      status: 409,
      code: 'INVALID_ASSIGNMENT_STATE',
    });
  });

  it('refuses every action on a closed assignment', () => {
    expect(refused.filter(([from]) => from === 'active')).toHaveLength(4);
    expect(refused.filter(([from]) => from === 'returned')).toHaveLength(4);
  });

  it('moves the asset with the assignment', () => {
    expect(assetStatusAfter('approve')).toBeNull();
    expect(assetStatusAfter('acknowledge')).toBe('assigned');
    expect(assetStatusAfter('reject')).toBe('available');
    expect(assetStatusAfter('cancel')).toBe('available');
  });

  it('treats the two pending states and active as open', () => {
    expect(ASSIGNMENT_STATUS_CODES.filter(isOpenAssignment)).toEqual([
      'pending_approval',
      'pending_acknowledgement',
      'active',
    ]);
  });

  it('round-trips every status through its database form', () => {
    for (const code of ASSIGNMENT_STATUS_CODES) {
      expect(fromDbAssignmentStatus(toDbAssignmentStatus(code))).toBe(code);
    }
  });

  it('starts with approval only when approval is on (FUN-13)', () => {
    expect(initialAssignmentStatus(true)).toBe('pending_approval');
    expect(initialAssignmentStatus(false)).toBe('pending_acknowledgement');
  });
});

describe('allocation date (ALC-2)', () => {
  it('allows today and earlier days on or after the purchase date', () => {
    expect(() => {
      assertAllocationDate('2026-12-11', '2026-12-11', '2026-12-11');
      assertAllocationDate('2026-12-01', '2026-12-11', null);
    }).not.toThrow();
  });

  it.each([
    ['tomorrow', '2026-12-12', null],
    ['before the purchase date', '2026-12-09', '2026-12-10'],
  ])('refuses a date %s', (_label, allocatedOn, purchaseDate) => {
    expect(
      thrown(() => {
        assertAllocationDate(allocatedOn, '2026-12-11', purchaseDate);
      }),
    ).toMatchObject({ status: 400, code: 'INVALID_ALLOCATION_DATE' });
  });

  it("takes today from the organization's time zone", () => {
    const now = new Date('2026-12-11T20:30:00Z');
    expect(todayInTimeZone('UTC', now)).toBe('2026-12-11');
    expect(todayInTimeZone('Asia/Kolkata', now)).toBe('2026-12-12');
    expect(todayInTimeZone('America/Los_Angeles', now)).toBe('2026-12-11');
  });
});
