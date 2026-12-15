import { AppError } from '../common/app-error';
import {
  asOfDate,
  assertResidual,
  calculateDepreciation,
  defaultResidual,
  fullMonthsBetween,
} from './depreciation-rules';
import type { DepreciationInput } from './depreciation-rules';

function codeOf(work: () => void): string | undefined {
  try {
    work();
  } catch (error) {
    return error instanceof AppError ? error.code : 'not an AppError';
  }
  return undefined;
}

const BASE: DepreciationInput = {
  purchaseCost: '1200.00',
  purchaseDate: '2026-01-15',
  usefulLifeYears: 5,
  residualValue: '200.00',
  asOf: '2026-01-15',
};

function at(asOf: string, changes: Partial<DepreciationInput> = {}) {
  const result = calculateDepreciation({ ...BASE, ...changes, asOf });
  if (!result.configured) {
    throw new Error(`not configured: ${result.missing.join(', ')}`);
  }
  return result;
}

describe('fullMonthsBetween (DPR-U01, FUN-14)', () => {
  it.each([
    ['2026-01-15', '2026-01-15', 0],
    ['2026-01-15', '2026-02-14', 0],
    ['2026-01-15', '2026-02-15', 1],
    ['2026-01-31', '2026-02-28', 0],
    ['2026-01-31', '2026-03-31', 2],
    ['2024-02-29', '2025-02-28', 11],
    ['2024-02-29', '2025-03-01', 12],
    ['2026-01-15', '2027-07-15', 18],
    ['2026-03-01', '2026-01-01', 0],
  ])('from %s to %s is %i', (start, end, months) => {
    expect(fullMonthsBetween(start, end)).toBe(months);
  });
});

describe('calculateDepreciation (DPR-U02 to DPR-U05, BR-37 to BR-39)', () => {
  it('follows the straight line by full months', () => {
    const figures = ['2026-01-15', '2026-02-15', '2027-07-15', '2031-01-15', '2032-09-01'].map(
      (asOf) => {
        const result = at(asOf);
        return [result.monthsElapsed, result.accumulatedDepreciation, result.bookValue];
      },
    );

    expect(at('2026-01-15').annualDepreciation).toBe('200.00');
    expect(figures).toEqual([
      [0, '0.00', '1200.00'],
      [1, '16.67', '1183.33'],
      [18, '300.00', '900.00'],
      [60, '1000.00', '200.00'],
      [79, '1000.00', '200.00'],
    ]);
    expect(at('2030-12-15').fullyDepreciated).toBe(false);
    expect(at('2031-01-15').fullyDepreciated).toBe(true);
  });

  it('reports the period and the as-of date', () => {
    expect(at('2027-07-20')).toMatchObject({
      startDate: '2026-01-15',
      endDate: '2031-01-15',
      asOf: '2027-07-20',
      purchaseCost: '1200.00',
      residualValue: '200.00',
      usefulLifeYears: 5,
    });
  });

  it('never goes below the residual, and handles a residual equal to the cost or a zero cost', () => {
    expect(at('2040-01-01').bookValue).toBe('200.00');
    const whole = at('2030-01-01', { residualValue: '1200.00' });
    expect([whole.annualDepreciation, whole.accumulatedDepreciation, whole.bookValue]).toEqual([
      '0.00',
      '0.00',
      '1200.00',
    ]);
    expect(whole.fullyDepreciated).toBe(true);
    const free = at('2030-01-01', { purchaseCost: '0.00', residualValue: null });
    expect([free.annualDepreciation, free.bookValue, free.schedule.length]).toEqual([
      '0.00',
      '0.00',
      5,
    ]);
  });

  it('counts a missing residual as zero', () => {
    const result = at('2031-01-15', { residualValue: null });
    expect([result.residualValue, result.annualDepreciation, result.bookValue]).toEqual([
      null,
      '240.00',
      '0.00',
    ]);
  });

  it('builds a yearly schedule that sums exactly to the depreciable amount (DPR-U05)', () => {
    const result = at('2026-06-01', {
      purchaseCost: '1000.00',
      residualValue: null,
      usefulLifeYears: 3,
      purchaseDate: '2025-03-10',
    });

    expect(result.schedule).toEqual([
      {
        year: 1,
        startDate: '2025-03-10',
        endDate: '2026-03-10',
        depreciation: '333.33',
        closingBookValue: '666.67',
      },
      {
        year: 2,
        startDate: '2026-03-10',
        endDate: '2027-03-10',
        depreciation: '333.34',
        closingBookValue: '333.33',
      },
      {
        year: 3,
        startDate: '2027-03-10',
        endDate: '2028-03-10',
        depreciation: '333.33',
        closingBookValue: '0.00',
      },
    ]);
  });

  it('keeps month-end and leap-day starts on valid dates', () => {
    const result = at('2026-06-01', { purchaseDate: '2024-02-29', usefulLifeYears: 2 });
    expect(result.schedule.map((row) => row.endDate)).toEqual(['2025-02-28', '2026-02-28']);
    expect(result.endDate).toBe('2026-02-28');
  });
});

describe('not configured (DPR-U06)', () => {
  it('names every missing setting and gives no figures', () => {
    expect(
      calculateDepreciation({
        purchaseCost: null,
        purchaseDate: null,
        usefulLifeYears: null,
        residualValue: null,
        asOf: '2026-12-15',
      }),
    ).toEqual({
      configured: false,
      missing: ['purchaseCost', 'purchaseDate', 'usefulLifeYears'],
    });
    expect(calculateDepreciation({ ...BASE, usefulLifeYears: null })).toEqual({
      configured: false,
      missing: ['usefulLifeYears'],
    });
  });
});

describe('asOfDate (DPR-U04)', () => {
  it('stops at an earlier retirement date', () => {
    expect(asOfDate('2026-12-15', null)).toBe('2026-12-15');
    expect(asOfDate('2026-12-15', '2026-06-30')).toBe('2026-06-30');
    expect(asOfDate('2026-12-15', '2026-12-20')).toBe('2026-12-15');
  });
});

describe('defaultResidual (DPR-U07, DPR-3)', () => {
  it('applies the category percent to the cost, rounded to the cent', () => {
    expect(defaultResidual('1234.56', '10.00')).toBe('123.46');
    expect(defaultResidual('1000', '0')).toBe('0.00');
    expect(defaultResidual('999.99', '100')).toBe('999.99');
    expect(defaultResidual(null, '10.00')).toBeNull();
    expect(defaultResidual('1000.00', null)).toBeNull();
  });
});

describe('assertResidual (DPR-U08, BR-38)', () => {
  it('needs a cost and stays within it', () => {
    expect(
      [
        [null, null],
        [null, '100.00'],
        ['0.00', '100.00'],
        ['100.00', '100.00'],
        ['100.01', '100.00'],
        ['10.00', null],
      ].map(([residual, cost]) =>
        codeOf(() => {
          assertResidual(residual ?? null, cost ?? null);
        }),
      ),
    ).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      'INVALID_RESIDUAL_VALUE',
      'INVALID_RESIDUAL_VALUE',
    ]);
  });
});
