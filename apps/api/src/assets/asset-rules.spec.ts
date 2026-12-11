import {
  assertWarrantyDates,
  ASSET_CONDITIONS,
  ASSET_STATUSES,
  canChangeStatus,
  formatAssetTag,
  isValidCost,
} from './asset-rules';

/** Runs an action that must throw and returns what it threw. */
function thrown(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the action to throw');
}

describe('formatAssetTag', () => {
  it('joins prefix, category code and a six-digit sequence', () => {
    expect(formatAssetTag('AST', 'LAPTOP', 7)).toBe('AST-LAPTOP-000007');
    expect(formatAssetTag('IT', 'MONITOR', 123456)).toBe('IT-MONITOR-123456');
  });

  it('keeps every digit once the sequence passes six digits', () => {
    expect(formatAssetTag('AST', 'LAPTOP', 1_000_000)).toBe('AST-LAPTOP-1000000');
  });
});

describe('canChangeStatus', () => {
  it('allows marking an available asset lost and a lost asset found', () => {
    expect(canChangeStatus('available', 'lost')).toBe(true);
    expect(canChangeStatus('lost', 'available')).toBe(true);
  });

  it('refuses every other pair, including no change', () => {
    for (const from of ASSET_STATUSES) {
      for (const to of ASSET_STATUSES) {
        const allowed =
          (from === 'available' && to === 'lost') || (from === 'lost' && to === 'available');
        expect(canChangeStatus(from, to)).toBe(allowed);
      }
    }
  });
});

describe('isValidCost', () => {
  it.each(['0', '0.5', '1250.00', '999999999999.99', '12.3'])('accepts %p', (cost) => {
    expect(isValidCost(cost)).toBe(true);
  });

  it.each(['-1', '1.234', '1e3', '', ' 1', '1,000', '1000000000000', '.5', '5.', 'NaN'])(
    'refuses %p',
    (cost) => {
      expect(isValidCost(cost)).toBe(false);
    },
  );
});

describe('assertWarrantyDates', () => {
  it('accepts an end on or after the start, or either date alone', () => {
    expect(() => {
      assertWarrantyDates('2026-01-01', '2026-01-01');
    }).not.toThrow();
    expect(() => {
      assertWarrantyDates('2026-01-01', '2027-01-01');
    }).not.toThrow();
    expect(() => {
      assertWarrantyDates(null, '2027-01-01');
    }).not.toThrow();
    expect(() => {
      assertWarrantyDates('2026-01-01', null);
    }).not.toThrow();
    expect(() => {
      assertWarrantyDates(null, null);
    }).not.toThrow();
  });

  it('refuses an end before the start with INVALID_WARRANTY_DATES', () => {
    expect(
      thrown(() => {
        assertWarrantyDates('2026-01-02', '2026-01-01');
      }),
    ).toMatchObject({ code: 'INVALID_WARRANTY_DATES', status: 400 });
  });
});

describe('the value lists', () => {
  it('holds the REQ conditions and the FUN-11 statuses', () => {
    expect(ASSET_CONDITIONS).toEqual(['new', 'good', 'fair', 'damaged']);
    expect(ASSET_STATUSES).toEqual([
      'available',
      'reserved',
      'assigned',
      'pending_inspection',
      'maintenance',
      'retired',
      'lost',
    ]);
  });
});
