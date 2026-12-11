import { AppError } from '../common/app-error';
import {
  INSPECTION_OUTCOMES,
  RETURN_STATUS_CODES,
  assertInspection,
  assertReturnDate,
  assetStatusForOutcome,
  fromDbOutcome,
  fromDbReturnStatus,
  toDbOutcome,
  toDbReturnStatus,
} from './return-rules';

function thrown(action: () => unknown): AppError {
  try {
    action();
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected the action to throw');
}

describe('assertReturnDate (RET-2, RET-U01)', () => {
  it('accepts today and the allocation day itself', () => {
    expect(() => {
      assertReturnDate('2026-12-11', '2026-12-11', '2026-12-01');
    }).not.toThrow();
    expect(() => {
      assertReturnDate('2026-12-01', '2026-12-11', '2026-12-01');
    }).not.toThrow();
  });

  it('refuses a future date', () => {
    const error = thrown(() => {
      assertReturnDate('2026-12-12', '2026-12-11', '2026-12-01');
    });
    expect(error.getStatus()).toBe(400);
    expect(error.code).toBe('INVALID_RETURN_DATE');
  });

  it('refuses a date before the allocation', () => {
    const error = thrown(() => {
      assertReturnDate('2026-11-30', '2026-12-11', '2026-12-01');
    });
    expect(error.code).toBe('INVALID_RETURN_DATE');
    expect(error.message).toMatch(/allocation/);
  });
});

describe('inspection (RET-4, RET-U02)', () => {
  it('maps each outcome to the asset status it sets', () => {
    expect(assetStatusForOutcome('available')).toBe('available');
    expect(assetStatusForOutcome('maintenance')).toBe('maintenance');
    expect(assetStatusForOutcome('lost')).toBe('lost');
  });

  it('needs notes for a lost asset only', () => {
    const error = thrown(() => {
      assertInspection('lost', null);
    });
    expect(error.getStatus()).toBe(400);
    expect(error.code).toBe('NOTES_REQUIRED');
    expect(() => {
      assertInspection('lost', 'Not found at the desk');
    }).not.toThrow();
    expect(() => {
      assertInspection('available', null);
    }).not.toThrow();
    expect(() => {
      assertInspection('maintenance', null);
    }).not.toThrow();
  });
});

describe('status mapping (RET-U03)', () => {
  it('round-trips every return status and outcome', () => {
    for (const status of RETURN_STATUS_CODES) {
      expect(fromDbReturnStatus(toDbReturnStatus(status))).toBe(status);
    }
    for (const outcome of INSPECTION_OUTCOMES) {
      expect(fromDbOutcome(toDbOutcome(outcome))).toBe(outcome);
    }
  });
});
