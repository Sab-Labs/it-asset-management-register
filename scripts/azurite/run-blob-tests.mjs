// Runs the Azure Blob document store tests against a fresh, disposable Azurite (STO-3).
//
//   npm run test:blob
//
// Starts the patched emulator from docker-compose.azurite.yml under its own Compose project,
// with a random account, a random key and a free loopback port, so it never touches the
// developer's own Azurite or its volume. Runs apps/api/test/*.blob.spec.ts, then removes the
// emulator and its volume even when the tests fail. The key exists only in this process and
// its children's environments; it is never printed.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const API = join(ROOT, 'apps', 'api');
const COMPOSE_FILE = join(ROOT, 'docker-compose.azurite.yml');

/** A free loopback port, chosen by the operating system. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });
}

const suffix = randomBytes(4).toString('hex');
const project = `itam-blobtest-${suffix}`;
const accountName = `itamblob${suffix}`;
const accountKey = randomBytes(64).toString('base64');
const port = await freePort();
const composeEnv = {
  ...process.env,
  AZURITE_ACCOUNT_NAME: accountName,
  AZURITE_ACCOUNT_KEY: accountKey,
  AZURITE_BLOB_PORT: String(port),
};
const compose = (...args) => ['compose', '-p', project, '-f', COMPOSE_FILE, ...args];

let status = 1;
try {
  console.log(`Starting a disposable Azurite (project ${project}, port ${String(port)})`);
  execFileSync('docker', compose('up', '-d', '--build', '--wait', 'azurite'), {
    cwd: ROOT,
    env: composeEnv,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const jest = spawnSync(
    process.execPath,
    [
      '--experimental-vm-modules',
      join(ROOT, 'node_modules', 'jest', 'bin', 'jest.js'),
      '--coverage=false',
      '--testPathIgnorePatterns=/node_modules/',
      '--testRegex',
      'test/.*\\.blob\\.spec\\.ts$',
    ],
    {
      cwd: API,
      stdio: 'inherit',
      env: {
        ...process.env,
        BLOB_TEST_ENDPOINT: `http://127.0.0.1:${String(port)}/${accountName}`,
        BLOB_TEST_ACCOUNT_NAME: accountName,
        BLOB_TEST_ACCOUNT_KEY: accountKey,
        BLOB_TEST_CONTAINER: `${project}-azurite-1`,
      },
    },
  );
  status = jest.status ?? 1;
} finally {
  console.log('Removing the disposable Azurite and its volume');
  spawnSync('docker', compose('down', '-v', '--rmi', 'local', '--remove-orphans'), {
    cwd: ROOT,
    env: composeEnv,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}
process.exit(status);
