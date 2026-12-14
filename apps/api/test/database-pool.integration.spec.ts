import type { PrismaClient } from '../src/generated/prisma/client';
import { createTestPrismaClient } from './support/test-database';

// CC-03: the bounded waits from database-pool.ts must reach every PostgreSQL session.
describe('database pool limits', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = createTestPrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('applies the statement and idle-in-transaction timeouts to the session', async () => {
    const [settings] = await prisma.$queryRaw<
      { statement: string; idle: string }[]
    >`SELECT current_setting('statement_timeout') AS statement,
             current_setting('idle_in_transaction_session_timeout') AS idle`;

    expect(settings).toEqual({ statement: '15s', idle: '30s' });
  });

  // The filter recognises a cancelled statement by this exact error shape.
  it('reports a cancelled statement as SQLSTATE 57014 in the driver error', async () => {
    const outcome = prisma.$transaction(async (transaction) => {
      await transaction.$executeRaw`SET LOCAL statement_timeout = '50ms'`;
      await transaction.$queryRaw`SELECT pg_sleep(1)`;
    });

    await expect(outcome).rejects.toMatchObject({
      name: 'PrismaClientKnownRequestError',
      meta: { driverAdapterError: { cause: { code: '57014' } } },
    });
  });
});
