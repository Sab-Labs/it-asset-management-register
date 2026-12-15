import type { AuthContext } from '../common/app-request';
import { windowDays } from '../warranty/warranty-rules';
import {
  foldProcurement,
  maintenanceAccess,
  procurementMonths,
  procurementWindow,
  sortGroups,
  statusOverview,
  warrantyBand,
} from './dashboard-rules';

function auth(
  permissions: string[],
  extra: Partial<Pick<AuthContext, 'employeeId' | 'departmentId'>> = {},
): AuthContext {
  return {
    userId: 'user-1',
    email: 'caller@example.test',
    roleCodes: [],
    mustChangePassword: false,
    permissions: new Set(permissions),
    employeeId: extra.employeeId,
    departmentId: extra.departmentId,
  };
}

describe('procurementMonths (DSH-U01)', () => {
  it('lists the 12 months up to the current one, oldest first, across a year boundary', () => {
    expect(procurementMonths('2027-01-15')).toEqual([
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
    ]);
  });

  it('handles December as the current month', () => {
    const months = procurementMonths('2026-12-31');
    expect(months[0]).toBe('2026-01');
    expect(months[11]).toBe('2026-12');
  });
});

describe('foldProcurement (DSH-U02, DSH-U03, DSH-D02)', () => {
  const months = procurementMonths('2026-12-15');

  it('adds purchase days into their months and fills empty months with zeros', () => {
    const result = foldProcurement(
      [
        { date: '2026-12-01', count: 2, cost: '100.10' },
        { date: '2026-12-14', count: 1, cost: '0.20' },
        { date: '2026-03-05', count: 1, cost: null },
      ],
      months,
      true,
    );
    expect(result).toHaveLength(12);
    expect(result[11]).toEqual({ month: '2026-12', count: 3, totalCost: '100.30' });
    expect(result[2]).toEqual({ month: '2026-03', count: 1, totalCost: '0.00' });
    expect(result[0]).toEqual({ month: '2026-01', count: 0, totalCost: '0.00' });
  });

  it('adds money exactly, without floating-point error', () => {
    const result = foldProcurement(
      [
        { date: '2026-12-01', count: 1, cost: '0.10' },
        { date: '2026-12-02', count: 1, cost: '0.20' },
        { date: '2026-12-03', count: 1, cost: '99999999999.99' },
      ],
      months,
      true,
    );
    expect(result[11]?.totalCost).toBe('100000000000.29');
  });

  it('ignores days outside the window', () => {
    const result = foldProcurement(
      [
        { date: '2025-12-31', count: 5, cost: '10.00' },
        { date: '2027-01-01', count: 5, cost: '10.00' },
      ],
      months,
      true,
    );
    expect(result.every((month) => month.count === 0)).toBe(true);
  });

  it('leaves the cost out below organization-wide scope', () => {
    const result = foldProcurement(
      [{ date: '2026-12-01', count: 2, cost: '100.00' }],
      months,
      false,
    );
    expect(result[11]).toEqual({ month: '2026-12', count: 2, totalCost: null });
    expect(result.every((month) => month.totalCost === null)).toBe(true);
  });
});

describe('warrantyBand (DSH-U04)', () => {
  it.each([
    [120, 'over90'],
    [91, 'over90'],
    [90, 'days61To90'],
    [61, 'days61To90'],
    [60, 'days31To60'],
    [31, 'days31To60'],
    [30, 'days0To30'],
    [0, 'days0To30'],
    [-1, 'expired'],
  ])('puts %i days left in %s', (daysLeft, band) => {
    expect(warrantyBand(daysLeft)).toBe(band);
  });
});

describe('nearing-expiry window (DSH-U05)', () => {
  it.each([
    [[90, 60, 30, 0], 90],
    [[14], 14],
    [[], 0],
  ])('uses the longest reminder interval of %j: %i days', (reminderDays, expected) => {
    expect(windowDays(reminderDays)).toBe(expected);
  });
});

describe('statusOverview (DSH-U06)', () => {
  it('lists all seven statuses in a fixed order, filling zeros', () => {
    expect(
      statusOverview([
        { status: 'lost', count: 1 },
        { status: 'available', count: 4 },
      ]),
    ).toEqual([
      { status: 'available', count: 4 },
      { status: 'reserved', count: 0 },
      { status: 'assigned', count: 0 },
      { status: 'pending_inspection', count: 0 },
      { status: 'maintenance', count: 0 },
      { status: 'retired', count: 0 },
      { status: 'lost', count: 1 },
    ]);
  });
});

describe('maintenanceAccess (DSH-U07, DSH-S04)', () => {
  it('gives no panel without a maintenance read permission', () => {
    expect(maintenanceAccess(auth(['assets.read.own', 'maintenance.request']))).toBeNull();
  });

  it('gives readers the whole organization, without "assigned to me"', () => {
    expect(maintenanceAccess(auth(['maintenance.read']))).toEqual({
      scope: { kind: 'all' },
      includeMine: false,
    });
  });

  it('adds "assigned to me" for people who work on tickets', () => {
    expect(maintenanceAccess(auth(['maintenance.read', 'maintenance.work']))).toEqual({
      scope: { kind: 'all' },
      includeMine: true,
    });
  });

  it('limits a department reader to the department', () => {
    expect(
      maintenanceAccess(auth(['maintenance.read.department'], { departmentId: 'dept-a' })),
    ).toEqual({
      scope: { kind: 'department', departmentId: 'dept-a', userId: 'user-1' },
      includeMine: false,
    });
  });

  it('refuses a department reader with no department rather than guess', () => {
    expect(() => maintenanceAccess(auth(['maintenance.read.department']))).toThrow();
  });
});

describe('procurementWindow (DSH-U01)', () => {
  it('runs from the first month to the first day after the last, across a year end', () => {
    expect(procurementWindow('2026-12-15')).toEqual({
      from: '2026-01-01',
      until: '2027-01-01',
    });
    expect(procurementWindow('2027-02-28')).toEqual({
      from: '2026-03-01',
      until: '2027-03-01',
    });
  });
});

describe('sortGroups (DSH-A02)', () => {
  it('orders largest first, then by name, with the unnamed group last among equals', () => {
    expect(
      sortGroups([
        { id: null, name: null, count: 3 },
        { id: 'b', name: 'Beta', count: 3 },
        { id: 'a', name: 'Alpha', count: 3 },
        { id: 'c', name: 'Gamma', count: 5 },
        { id: 'd', name: 'Delta', count: 1 },
      ]).map((group) => group.id),
    ).toEqual(['c', 'a', 'b', null, 'd']);
  });

  it('puts the unnamed group first when it is the largest', () => {
    expect(
      sortGroups([
        { id: 'a', name: 'Alpha', count: 1 },
        { id: null, name: null, count: 4 },
      ]).map((group) => group.id),
    ).toEqual([null, 'a']);
  });
});
