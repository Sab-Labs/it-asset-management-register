// The disposable database: the only one this tool can reach.
//
// There is deliberately no way to pass a database URL. The tool creates its own PostgreSQL
// container, marks it, and refuses to write to anything that does not carry that mark.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const API_DIR = resolve(ROOT, 'apps/api');
export const WEB_DIR = resolve(ROOT, 'apps/web');
export const apiRequire = createRequire(resolve(API_DIR, 'package.json'));

export const CONTAINER = Object.freeze({
  name: 'itam-sample-data',
  labelKey: 'itam.purpose',
  labelValue: 'disposable-sample-data',
  // PostgreSQL 18, pinned by digest so every run uses the same server.
  image: 'postgres@sha256:4239b4eefbca93fc6c8acc998198c6fdccfdf74d1c05f4aebf882998bdc01411',
  port: 55433,
  user: 'itam_sample',
  database: 'itam_sample_data',
});

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;
const READY_TIMEOUT_MS = 90_000;
const LOCAL_DOCKER_HOST = /^(npipe:\/{4}\.\/pipe\/|unix:\/{3})/;

export function assertNotProduction(environment) {
  if (environment['NODE_ENV']?.trim().toLowerCase() === 'production') {
    throw new Error('Sample data is for testing only: refusing to run with NODE_ENV=production');
  }
}

/** A container on another machine is not a disposable local database, whatever its label says. */
export function assertLocalDocker(host) {
  if (!LOCAL_DOCKER_HOST.test(host)) {
    throw new Error('Docker must run on this computer: refusing to use a remote Docker engine');
  }
}

/** Takes one entry of `docker inspect`. Everything is checked, because this guards deletes too. */
export function assertDisposableContainer(inspected) {
  if (inspected.Config.Labels?.[CONTAINER.labelKey] !== CONTAINER.labelValue) {
    throw new Error('Refusing: this container was not created by the sample-data tool');
  }
  if (inspected.Name !== `/${CONTAINER.name}`) {
    throw new Error('Refusing: the container has an unexpected name');
  }
  if (inspected.Config.Image !== CONTAINER.image) {
    throw new Error('Refusing: the container runs an unexpected image');
  }
  const bindings = inspected.HostConfig.PortBindings?.['5432/tcp'] ?? [];
  const isLoopbackOnly =
    bindings.length === 1 &&
    bindings[0].HostIp === '127.0.0.1' &&
    bindings[0].HostPort === String(CONTAINER.port);
  if (!isLoopbackOnly) {
    throw new Error(`Refusing: the database must be on loopback port ${CONTAINER.port} only`);
  }
}

/** One password for every sample account. No default, and the value never reaches a message. */
export function readSamplePassword(environment) {
  const password = environment['SAMPLE_DATA_PASSWORD'];
  if (password === undefined || password === '') {
    throw new Error('Set SAMPLE_DATA_PASSWORD: the sign-in password for the sample accounts');
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(
      `SAMPLE_DATA_PASSWORD must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters`,
    );
  }
  return password;
}

function docker(args, environment = process.env) {
  const result = spawnSync('docker', args, { encoding: 'utf8', env: environment });
  if (result.error !== undefined) throw new Error('Docker is not available: start Docker first');
  if (result.status !== 0) throw new Error(`docker ${args[0]} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function checkEnvironment() {
  assertNotProduction(process.env);
  // DOCKER_HOST wins over the selected context, so it is the one to check when it is set.
  const host =
    process.env['DOCKER_HOST'] ||
    docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']);
  assertLocalDocker(host);
}

/** The verified container, or undefined when there is none. Throws if the name is not ours. */
function findContainer() {
  const id = docker(['ps', '-aq', '--no-trunc', '--filter', `name=^/${CONTAINER.name}$`]);
  if (id === '') return undefined;
  const [inspected] = JSON.parse(docker(['inspect', id]));
  assertDisposableContainer(inspected);
  return inspected;
}

/** Deletes the container and its data. Returns false when there was nothing to delete. */
export function removeDatabase() {
  checkEnvironment();
  const existing = findContainer();
  if (existing === undefined) return false;
  docker(['rm', '--force', '--volumes', existing.Id]);
  return true;
}

export function portInUse(port) {
  return new Promise((done) => {
    const socket = connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
  });
}

const markerFor = (containerId) => `${CONTAINER.labelValue}:${containerId}`;

function connectionString(inspected) {
  const prefix = 'POSTGRES_PASSWORD=';
  const entry = inspected.Config.Env.find((line) => line.startsWith(prefix));
  const password = encodeURIComponent(entry.slice(prefix.length));
  const { user, port, database } = CONTAINER;
  return `postgresql://${user}:${password}@127.0.0.1:${port}/${database}`;
}

async function query(url, sql) {
  const { Client } = apiRequire('pg');
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

async function waitUntilReady(url) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  for (;;) {
    try {
      await query(url, 'SELECT 1');
      return;
    } catch {
      // The message could name the connection, so it is dropped rather than shown.
      if (Date.now() > deadline) throw new Error('The sample database did not start in time');
      await new Promise((done) => setTimeout(done, 500));
    }
  }
}

/** Replaces any earlier sample database with a new, empty, marked one. */
export async function createDatabase() {
  removeDatabase();
  if (await portInUse(CONTAINER.port)) {
    throw new Error(`Port ${CONTAINER.port} is in use by something else`);
  }
  docker(
    [
      ...['run', '--detach', '--name', CONTAINER.name],
      ...['--label', `${CONTAINER.labelKey}=${CONTAINER.labelValue}`],
      // Named without a value, so it is inherited and never appears in a process list.
      ...['--env', 'POSTGRES_PASSWORD'],
      ...['--env', `POSTGRES_USER=${CONTAINER.user}`],
      ...['--env', `POSTGRES_DB=${CONTAINER.database}`],
      ...['--publish', `127.0.0.1:${CONTAINER.port}:5432`],
      CONTAINER.image,
    ],
    { ...process.env, POSTGRES_PASSWORD: randomBytes(32).toString('base64url') },
  );
  const inspected = findContainer();
  const url = connectionString(inspected);
  await waitUntilReady(url);
  const [{ tables }] = await query(
    url,
    "SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema = 'public'",
  );
  if (tables !== 0) throw new Error('Refusing: the new database is not empty');
  await query(url, `COMMENT ON DATABASE ${CONTAINER.database} IS '${markerFor(inspected.Id)}'`);
  return { url, containerId: inspected.Id };
}

/** Finds the existing sample database and proves it is the one this tool made. */
export async function openDatabase() {
  checkEnvironment();
  const inspected = findContainer();
  if (inspected === undefined) throw new Error('There is no sample database: run "seed" first');
  if (!inspected.State.Running) docker(['start', inspected.Id]);
  const url = connectionString(inspected);
  await waitUntilReady(url);
  await assertMarked((sql) => query(url, sql), inspected.Id);
  return { url, containerId: inspected.Id };
}

/** Takes the caller's own connection, so the check covers the one that will do the writing. */
export async function assertMarked(runQuery, containerId) {
  const [row] = await runQuery(
    `SELECT current_database()::text AS name, shobj_description(oid, 'pg_database') AS marker
       FROM pg_database WHERE datname = current_database()`,
  );
  if (row?.name !== CONTAINER.database || row.marker !== markerFor(containerId)) {
    throw new Error('Refusing: this is not the sample database this tool created');
  }
}
