import type { PrismaClient } from '../../generated/prisma/client';
import { DATABASE_POOL_LIMITS } from '../database-pool';
import { SEED_TRANSACTION_OPTIONS, seedDatabase } from './seed-database';

describe('seedDatabase', () => {
  it('runs its transaction with an explicit limit instead of the 5-second default', async () => {
    const transaction = jest.fn().mockResolvedValue({ isAdminCreated: false });
    const prisma = {
      userRole: { count: jest.fn().mockResolvedValue(1) },
      $transaction: transaction,
    } as unknown as PrismaClient;

    await seedDatabase(prisma, {
      email: 'seed.admin@example.test',
      password: 'synthetic-not-a-real-password',
    });

    expect(SEED_TRANSACTION_OPTIONS.timeout).toBe(DATABASE_POOL_LIMITS.idleInTransactionTimeoutMs);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), SEED_TRANSACTION_OPTIONS);
  });
});
