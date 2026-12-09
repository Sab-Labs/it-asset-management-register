import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadLocalEnvFile } from './load-local-env-file';

const VARIABLE = 'ITAM_TEST_LOAD_ENV_VALUE';

describe('loadLocalEnvFile', () => {
  let directory: string;
  let envFilePath: string;
  const originalNodeEnv = process.env['NODE_ENV'];

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'itam-env-'));
    envFilePath = join(directory, '.env');
    writeFileSync(envFilePath, `${VARIABLE}=from-file\n`);
    Reflect.deleteProperty(process.env, VARIABLE);
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
    Reflect.deleteProperty(process.env, VARIABLE);
    process.env['NODE_ENV'] = originalNodeEnv;
  });

  it('loads variables from the file', () => {
    loadLocalEnvFile(envFilePath);

    expect(process.env[VARIABLE]).toBe('from-file');
  });

  it('does not override a variable that is already set', () => {
    process.env[VARIABLE] = 'from-environment';

    loadLocalEnvFile(envFilePath);

    expect(process.env[VARIABLE]).toBe('from-environment');
  });

  it('does nothing when the file does not exist', () => {
    expect(() => {
      loadLocalEnvFile(join(directory, 'missing.env'));
    }).not.toThrow();
    expect(process.env[VARIABLE]).toBeUndefined();
  });

  it('does nothing in production', () => {
    process.env['NODE_ENV'] = 'production';

    loadLocalEnvFile(envFilePath);

    expect(process.env[VARIABLE]).toBeUndefined();
  });
});
