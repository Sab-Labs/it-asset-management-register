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
      audit_logs, notifications, software_license_seats, software_licenses, asset_retirements, asset_maintenance_events, asset_documents, asset_maintenance_requests, asset_amc_contracts, asset_transfers, asset_returns, asset_assignments, asset_lifecycle_events, assets, asset_tag_sequences, refresh_tokens, user_roles, role_permissions,
      departments, employees, locations, asset_categories, users, roles, permissions,
      organization_settings, organization_logos
    RESTART IDENTITY CASCADE
  `;
  // The migration creates the one settings row; tests start from the same state.
  await prisma.$executeRaw`INSERT INTO organization_settings DEFAULT VALUES`;
}
