import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// Local development convenience: read the repository-root .env when it exists.
// Deployed environments supply DATABASE_URL through the secret store instead.
const rootEnvFile = resolve(import.meta.dirname, '../../.env');
if (process.env['DATABASE_URL'] === undefined && existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node dist/database/seed/run-seed.js',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
