import { loadLocalEnvFile } from '../../config/load-local-env-file';
import { createPrismaClient } from '../create-prisma-client';
import { readSeedAdminInput } from './read-seed-admin-input';
import { seedDatabase } from './seed-database';

async function runSeed(): Promise<void> {
  loadLocalEnvFile();
  const databaseUrl = process.env['DATABASE_URL'];
  if (databaseUrl === undefined || databaseUrl === '') {
    throw new Error('DATABASE_URL is required');
  }
  const admin = readSeedAdminInput(process.env);
  const prisma = createPrismaClient(databaseUrl);
  try {
    const result = await seedDatabase(prisma, admin);
    console.log(
      result.isAdminCreated
        ? 'Seed complete: roles and permissions synced, first Super Admin created.'
        : 'Seed complete: roles and permissions synced, existing Super Admin left unchanged.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

runSeed().catch((error: unknown) => {
  // Message only: a full error object could carry connection details.
  console.error('Seed failed:', error instanceof Error ? error.message : 'unknown error');
  process.exit(1);
});
