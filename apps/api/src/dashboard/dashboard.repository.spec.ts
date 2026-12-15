import type { PrismaService } from '../database/prisma.service';
import { DashboardRepository } from './dashboard.repository';
import type { DashboardInput } from './dashboard.repository';

interface GroupByArgs {
  by: string[];
}

/** A stand-in database that answers grouped queries and records what was asked. */
function fakeDatabase() {
  const assetFindMany = jest.fn();
  const transactionOptions: unknown[] = [];
  const tx = {
    asset: {
      findMany: assetFindMany,
      count: jest.fn(() => Promise.resolve(0)),
      groupBy: jest.fn((args: GroupByArgs) => {
        switch (args.by[0]) {
          case 'status':
            return Promise.resolve([{ status: 'AVAILABLE', _count: { _all: 2 } }]);
          case 'departmentId':
            return Promise.resolve([
              { departmentId: 'dept-1', _count: { _all: 1 } },
              { departmentId: null, _count: { _all: 3 } },
            ]);
          case 'purchaseDate':
            return Promise.resolve([
              {
                purchaseDate: new Date('2026-12-01T00:00:00Z'),
                _count: { _all: 2 },
                _sum: { purchaseCost: { toFixed: () => '12.50' } },
              },
              {
                purchaseDate: new Date('2026-11-02T00:00:00Z'),
                _count: { _all: 1 },
                _sum: { purchaseCost: null },
              },
              { purchaseDate: null, _count: { _all: 9 }, _sum: { purchaseCost: null } },
            ]);
          default:
            return Promise.resolve([]);
        }
      }),
    },
    assetCategory: { findMany: jest.fn(() => Promise.resolve([])) },
    department: { findMany: jest.fn(() => Promise.resolve([{ id: 'dept-1', name: 'IT' }])) },
    location: { findMany: jest.fn(() => Promise.resolve([])) },
    assetMaintenanceRequest: {
      groupBy: jest.fn(() => Promise.resolve([{ status: 'OPEN', _count: { _all: 4 } }])),
      count: jest.fn(() => Promise.resolve(1)),
    },
  };
  const prisma = {
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>, options: unknown) => {
      transactionOptions.push(options);
      return work(tx);
    }),
  };
  return { prisma, tx, assetFindMany, transactionOptions };
}

const INPUT: DashboardInput = {
  scope: { kind: 'all' },
  today: '2026-12-15',
  nearingDays: 90,
  purchasesFrom: '2026-01-01',
  purchasesUntil: '2027-01-01',
  maintenance: null,
};

describe('DashboardRepository (DSH-A06)', () => {
  it('computes every figure with grouped queries in one read transaction', async () => {
    const database = fakeDatabase();
    const repository = new DashboardRepository(database.prisma as unknown as PrismaService);

    const data = await repository.load(INPUT);

    expect(database.assetFindMany).not.toHaveBeenCalled();
    expect(database.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(database.transactionOptions).toEqual([{ isolationLevel: 'RepeatableRead' }]);
    expect(data.statuses).toEqual([{ status: 'AVAILABLE', count: 2 }]);
    expect(data.departments).toEqual([
      { id: 'dept-1', name: 'IT', count: 1 },
      { id: null, name: null, count: 3 },
    ]);
  });

  it('keeps dated purchase days only, with a null cost when none was recorded', async () => {
    const repository = new DashboardRepository(fakeDatabase().prisma as unknown as PrismaService);

    const data = await repository.load(INPUT);

    expect(data.purchaseDays).toEqual([
      { date: '2026-12-01', count: 2, cost: '12.50' },
      { date: '2026-11-02', count: 1, cost: null },
    ]);
  });

  it('skips the maintenance panel when the caller gets none', async () => {
    const database = fakeDatabase();
    const repository = new DashboardRepository(database.prisma as unknown as PrismaService);

    expect((await repository.load(INPUT)).maintenance).toBeNull();
    expect(database.tx.assetMaintenanceRequest.groupBy).not.toHaveBeenCalled();
  });

  it('counts "assigned to me" only when asked', async () => {
    const database = fakeDatabase();
    const repository = new DashboardRepository(database.prisma as unknown as PrismaService);

    const withoutMine = await repository.load({
      ...INPUT,
      maintenance: { scope: { kind: 'all' }, mineUserId: null },
    });
    expect(withoutMine.maintenance).toEqual({
      statuses: [{ status: 'OPEN', count: 4 }],
      mine: null,
    });
    expect(database.tx.assetMaintenanceRequest.count).not.toHaveBeenCalled();

    const withMine = await repository.load({
      ...INPUT,
      maintenance: { scope: { kind: 'all' }, mineUserId: 'user-1' },
    });
    expect(withMine.maintenance?.mine).toBe(1);
  });
});
