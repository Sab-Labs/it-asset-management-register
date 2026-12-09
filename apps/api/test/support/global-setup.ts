import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { loadLocalEnvFile } from '../../src/config/load-local-env-file';

const API_ROOT = resolve(__dirname, '../..');
const TEST_DATABASE_SUFFIX = '_test';
const SAFE_DATABASE_NAME = /^[a-z][a-z0-9_]{0,62}$/;

function buildTestDatabaseUrl(databaseUrl: string): { url: string; name: string } {
  const url = new URL(databaseUrl);
  const baseName = url.pathname.replace(/^\//, '');
  const name = baseName.endsWith(TEST_DATABASE_SUFFIX)
    ? baseName
    : `${baseName}${TEST_DATABASE_SUFFIX}`;
  if (!SAFE_DATABASE_NAME.test(name)) {
    throw new Error('Test database name must be lowercase letters, digits and underscores');
  }
  url.pathname = `/${name}`;
  return { url: url.toString(), name };
}

async function createDatabaseIfMissing(databaseUrl: string, name: string): Promise<void> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (existing.rowCount === 0) {
      // Identifiers cannot be parameterized; the name is validated against SAFE_DATABASE_NAME.
      await client.query(`CREATE DATABASE "${name}"`);
    }
  } finally {
    await client.end();
  }
}

async function emptyDatabase(testDatabaseUrl: string): Promise<void> {
  const client = new Client({ connectionString: testDatabaseUrl });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  } finally {
    await client.end();
  }
}

/**
 * Prepares a dedicated "<name>_test" database: emptied, then migrated from scratch on
 * every run, which also proves the migrations apply cleanly to an empty database.
 * The development database is never touched.
 */
export default async function globalSetup(): Promise<void> {
  loadLocalEnvFile();
  const databaseUrl = process.env['DATABASE_URL'];
  if (databaseUrl === undefined || databaseUrl === '') {
    throw new Error('DATABASE_URL is required to run tests. See README.md, "Setup".');
  }
  const testDatabase = buildTestDatabaseUrl(databaseUrl);

  await createDatabaseIfMissing(databaseUrl, testDatabase.name);
  await emptyDatabase(testDatabase.url);
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: testDatabase.url },
    stdio: 'pipe',
  });

  process.env['TEST_DATABASE_URL'] = testDatabase.url;
}
