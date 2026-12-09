import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

// From src/config (tests) and dist/config (build) alike, four levels up is the repository root.
const DEFAULT_ENV_FILE_PATH = resolve(__dirname, '../../../../.env');

/**
 * Local development convenience: loads the repository-root .env when it exists.
 * Variables already set in the environment are never overridden. Does nothing in
 * production, where configuration comes from the secret store.
 */
export function loadLocalEnvFile(envFilePath: string = DEFAULT_ENV_FILE_PATH): void {
  if (process.env['NODE_ENV'] === 'production') {
    return;
  }
  if (!existsSync(envFilePath)) {
    return;
  }
  const parsed = parseEnv(readFileSync(envFilePath, 'utf8'));
  for (const [name, value] of Object.entries(parsed)) {
    if (value !== undefined && process.env[name] === undefined) {
      process.env[name] = value;
    }
  }
}
