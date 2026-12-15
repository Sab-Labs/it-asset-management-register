import { AppError } from '../common/app-error';
import type { AssetStatusCode } from '../assets/asset-rules';
import {
  assertDisposalDate,
  assertRetirable,
  assertRetirementDate,
  currentStage,
  lifecycleStages,
} from './retirement-rules';
import type { LifecycleInput } from './retirement-rules';

function codeOf(work: () => void): string | undefined {
  try {
    work();
  } catch (error) {
    return error instanceof AppError ? error.code : 'not an AppError';
  }
  return undefined;
}

const STATUSES: readonly AssetStatusCode[] = [
  'available',
  'reserved',
  'assigned',
  'pending_inspection',
  'maintenance',
  'retired',
  'lost',
];

describe('assertRetirable (RTR-U01, FUN-22, BR-36)', () => {
  it('allows Available, Pending Inspection, Maintenance and Lost only', () => {
    expect(
      Object.fromEntries(
        STATUSES.map((status) => [
          status,
          codeOf(() => {
            assertRetirable(status);
          }) ?? 'ok',
        ]),
      ),
    ).toEqual({
      available: 'ok',
      reserved: 'ASSET_HELD',
      assigned: 'ASSET_HELD',
      pending_inspection: 'ok',
      maintenance: 'ok',
      retired: 'ASSET_RETIRED',
      lost: 'ok',
    });
  });
});

describe('assertRetirementDate (RTR-U02)', () => {
  it('accepts today and earlier, and refuses the future', () => {
    expect(
      codeOf(() => {
        assertRetirementDate('2026-12-14', '2026-12-14');
      }),
    ).toBeUndefined();
    expect(
      codeOf(() => {
        assertRetirementDate('2025-01-01', '2026-12-14');
      }),
    ).toBeUndefined();
    expect(
      codeOf(() => {
        assertRetirementDate('2026-12-15', '2026-12-14');
      }),
    ).toBe('INVALID_RETIREMENT_DATE');
  });
});

describe('assertDisposalDate (RTR-U03)', () => {
  it('accepts no date, the retirement date and later up to today', () => {
    for (const date of [null, '2026-12-01', '2026-12-10', '2026-12-14']) {
      expect(
        codeOf(() => {
          assertDisposalDate(date, '2026-12-01', '2026-12-14');
        }),
      ).toBeUndefined();
    }
  });

  it('refuses a date before the retirement or in the future', () => {
    for (const date of ['2026-11-30', '2026-12-15']) {
      expect(
        codeOf(() => {
          assertDisposalDate(date, '2026-12-01', '2026-12-14');
        }),
      ).toBe('INVALID_DISPOSAL_DATE');
    }
  });
});

const at = (day: number): Date => new Date(Date.UTC(2026, 0, day));

function input(
  events: LifecycleInput['events'],
  purchaseDate: Date | null = at(1),
): LifecycleInput {
  return { purchaseDate, registeredAt: at(2), events };
}

function reached(value: ReturnType<typeof lifecycleStages>): Record<string, string | null> {
  return Object.fromEntries(
    value.map((entry) => [entry.stage, entry.reachedAt?.toISOString().slice(0, 10) ?? null]),
  );
}

describe('lifecycleStages (RTR-U04, RTR-4)', () => {
  it('shows only procurement, registration and available for a new asset', () => {
    expect(
      reached(lifecycleStages(input([{ fromStatus: null, toStatus: 'available', at: at(2) }]))),
    ).toEqual({
      procurement: '2026-01-01',
      registration: '2026-01-02',
      available: '2026-01-02',
      allocation: null,
      active_usage: null,
      maintenance: null,
      return: null,
      reallocation: null,
      retirement: null,
    });
  });

  it('has no procurement stage without a purchase date', () => {
    const stages = lifecycleStages(input([], null));
    expect(stages[0]).toEqual({ stage: 'procurement', reachedAt: null });
  });

  it('tracks allocation, use, return, repair, reallocation and retirement in order', () => {
    const events: LifecycleInput['events'] = [
      { fromStatus: null, toStatus: 'available', at: at(2) },
      { fromStatus: 'available', toStatus: 'reserved', at: at(3) },
      { fromStatus: 'reserved', toStatus: 'assigned', at: at(4) },
      { fromStatus: 'assigned', toStatus: 'maintenance', at: at(5) },
      { fromStatus: 'maintenance', toStatus: 'assigned', at: at(6) },
      { fromStatus: 'assigned', toStatus: 'pending_inspection', at: at(7) },
      { fromStatus: 'pending_inspection', toStatus: 'available', at: at(8) },
      { fromStatus: 'available', toStatus: 'reserved', at: at(9) },
      { fromStatus: 'reserved', toStatus: 'assigned', at: at(10) },
      { fromStatus: 'assigned', toStatus: 'pending_inspection', at: at(11) },
      { fromStatus: 'pending_inspection', toStatus: 'retired', at: at(12) },
    ];
    expect(reached(lifecycleStages(input(events)))).toEqual({
      procurement: '2026-01-01',
      registration: '2026-01-02',
      available: '2026-01-02',
      allocation: '2026-01-03',
      active_usage: '2026-01-04',
      maintenance: '2026-01-05',
      return: '2026-01-07',
      reallocation: '2026-01-09',
      retirement: '2026-01-12',
    });
  });

  it('counts a direct allocation to Assigned as allocation and use', () => {
    const events: LifecycleInput['events'] = [
      { fromStatus: 'available', toStatus: 'assigned', at: at(3) },
    ];
    const value = reached(lifecycleStages(input(events)));
    expect(value['allocation']).toBe('2026-01-03');
    expect(value['active_usage']).toBe('2026-01-03');
  });

  it('does not treat the return from repair to Assigned as a reallocation', () => {
    const events: LifecycleInput['events'] = [
      { fromStatus: 'available', toStatus: 'reserved', at: at(3) },
      { fromStatus: 'reserved', toStatus: 'assigned', at: at(4) },
      { fromStatus: 'assigned', toStatus: 'pending_inspection', at: at(5) },
      { fromStatus: 'pending_inspection', toStatus: 'maintenance', at: at(6) },
      { fromStatus: 'maintenance', toStatus: 'assigned', at: at(7) },
    ];
    expect(reached(lifecycleStages(input(events)))['reallocation']).toBeNull();
  });
});

describe('currentStage (RTR-U05)', () => {
  it('maps every status, and Lost to none', () => {
    expect(Object.fromEntries(STATUSES.map((status) => [status, currentStage(status)]))).toEqual({
      available: 'available',
      reserved: 'allocation',
      assigned: 'active_usage',
      pending_inspection: 'return',
      maintenance: 'maintenance',
      retired: 'retirement',
      lost: null,
    });
  });
});
