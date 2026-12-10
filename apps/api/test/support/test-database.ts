import { createPrismaClient } from '../../src/database/create-prisma-client';
import type { PrismaClient } from '../../src/generated/prisma/client';

export function createTestPrismaClient(): PrismaClient {
  const testDatabaseUrl = process.env['TEST_DATABASE_URL'];
  if (testDatabaseUrl === undefined) {
    throw new Error('TEST_DATABASE_URL is not set; the Jest global setup did not run');
  }
  return createPrismaClient(testDatabaseUrl);
}

/** Removes all rows so each test starts from an empty, migrated database. */
export async function clearTestData(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRaw`
    TRUNCATE TABLE
      audit_logs, refresh_tokens, user_roles, role_permissions,
      departments, employees, locations, asset_categories, users, roles, permissions
    RESTART IDENTITY CASCADE
  `;
}
