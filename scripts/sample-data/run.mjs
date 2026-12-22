// Sample data for manual testing: 150 assets, 50 employees and about three years of history.
//
//   node scripts/sample-data/run.mjs seed    create or replace the sample database
//   node scripts/sample-data/run.mjs start   run the app on it (http://localhost:3000)
//   node scripts/sample-data/run.mjs down    delete the sample database
//
// See README.md in this folder.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import {
  API_DIR,
  apiRequire,
  assertMarked,
  createDatabase,
  openDatabase,
  portInUse,
  readSamplePassword,
  removeDatabase,
  WEB_DIR,
} from './environment.mjs';
import { buildPlan } from './plan.mjs';
import { playTimeline } from './timeline.mjs';
import { verifySampleData } from './verify.mjs';

const ADMIN_EMAIL = 'admin@example.test';
const API_PORT = 3001; // The web build's /api rewrite points here (apps/web/next.config.ts).
const WEB_PORT = 3000;
const UPLOAD_DIR = join(tmpdir(), 'itam-sample-data-uploads');
const READ_AFTER_DAYS = 14;

const fromBuild = (path) => apiRequire(resolve(API_DIR, 'dist', path));

function assertBuilt(...files) {
  if (!files.every((file) => existsSync(file))) {
    throw new Error('Build output is missing: run "npm run build" first');
  }
}

/** Every setting is given here, so nothing is ever taken from the repository's .env. */
function apiEnvironment(databaseUrl, changes = {}) {
  return {
    NODE_ENV: 'development',
    API_PORT: String(API_PORT),
    DATABASE_URL: databaseUrl,
    JWT_ACCESS_SECRET: randomBytes(48).toString('base64url'),
    WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
    COOKIE_SECURE: 'true',
    SWAGGER_ENABLED: 'false',
    TRUST_PROXY: 'loopback',
    RATE_LIMIT_PER_MINUTE: '120',
    STRICT_RATE_LIMIT_PER_MINUTE: '10',
    UPLOAD_DIR,
    NOTIFICATION_JOB_ENABLED: 'false',
    ...changes,
  };
}

function migrate(databaseUrl) {
  const prismaCli = apiRequire.resolve('prisma/build/index.js');
  const result = spawnSync(
    process.execPath,
    [prismaCli, 'migrate', 'deploy', '--config', 'prisma7.config.ts'],
    { cwd: API_DIR, env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: 'utf8' },
  );
  if (result.status !== 0) throw new Error(`Migration failed: ${redact(result.stderr)}`);
}

const redact = (text) => String(text).replace(/postgres(ql)?:\/\/\S+/g, '[database]');

/** The API's own classes, resolved from its module container without opening a port. */
async function openApi() {
  const { NestFactory } = apiRequire('@nestjs/core');
  const { AppModule } = fromBuild('app.module.js');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
    abortOnError: false,
  });
  const get = (path, name) => app.get(fromBuild(path)[name], { strict: false });
  return {
    close: () => app.close(),
    prisma: get('database/prisma.service.js', 'PrismaService'),
    accounts: get('auth/auth-user.repository.js', 'AuthUserRepository'),
    createUser: get('users/use-cases/create-user.use-case.js', 'CreateUserUseCase'),
    setUserStatus: get('users/use-cases/set-user-status.use-case.js', 'SetUserStatusUseCase'),
    settings: get('settings/use-cases/manage-settings.use-case.js', 'UpdateSettingsUseCase'),
    categories: get(
      'asset-categories/use-cases/manage-asset-category.use-case.js',
      'ManageAssetCategoryUseCase',
    ),
    departments: get(
      'departments/use-cases/manage-department.use-case.js',
      'ManageDepartmentUseCase',
    ),
    locations: get('locations/use-cases/manage-location.use-case.js', 'ManageLocationUseCase'),
    employees: get('employees/use-cases/manage-employee.use-case.js', 'ManageEmployeeUseCase'),
    assets: get('assets/use-cases/manage-asset.use-case.js', 'ManageAssetUseCase'),
    assignments: get(
      'assignments/use-cases/manage-assignment.use-case.js',
      'ManageAssignmentUseCase',
    ),
    returns: get('returns/use-cases/manage-return.use-case.js', 'ManageReturnUseCase'),
    transfers: get('transfers/use-cases/manage-transfer.use-case.js', 'ManageTransferUseCase'),
    maintenance: get(
      'maintenance-requests/use-cases/manage-maintenance.use-case.js',
      'ManageMaintenanceUseCase',
    ),
    retirements: get(
      'retirements/use-cases/manage-retirement.use-case.js',
      'ManageRetirementUseCase',
    ),
    contracts: get(
      'warranty/use-cases/manage-amc-contract.use-case.js',
      'ManageAmcContractUseCase',
    ),
    reminders: get(
      'notifications/use-cases/expiry-notifications.use-case.js',
      'ExpiryNotificationsUseCase',
    ),
  };
}

/** The app's password rules, checked before the slow part instead of halfway through it. */
function assertStrongPassword(password, plan) {
  const { findPasswordPolicyViolation } = fromBuild('auth/password-policy.js');
  for (const email of [ADMIN_EMAIL, ...plan.employees.map((employee) => employee.email)]) {
    const violation = findPasswordPolicyViolation(password, email);
    if (violation !== undefined) throw new Error(`SAMPLE_DATA_PASSWORD: ${violation}`);
  }
}

/** The two things a person would do by hand in the app: a first sign-in and reading the inbox. */
async function settleAccounts(prisma) {
  await prisma.user.updateMany({
    data: { mustChangePassword: false, temporaryPasswordExpiresAt: null },
  });
  await prisma.$executeRaw`
    UPDATE notifications SET read_at = created_at + interval '3 hours'
     WHERE created_at < now() - make_interval(days => ${READ_AFTER_DAYS}::int)`;
}

async function seed() {
  const password = readSamplePassword(process.env);
  assertBuilt(resolve(API_DIR, 'dist/main.js'));
  const plan = buildPlan(new Date().toISOString().slice(0, 10));
  assertStrongPassword(password, plan);

  console.log('Creating an empty disposable database');
  const { url, containerId } = await createDatabase();
  let api;
  try {
    migrate(url);
    Object.assign(process.env, apiEnvironment(url));
    api = await openApi();
    await assertMarked((sql) => api.prisma.$queryRawUnsafe(sql), containerId);
    console.log('Playing three years of asset history (about two minutes)');
    const { seedDatabase } = fromBuild('database/seed/seed-database.js');
    await playTimeline({
      api,
      plan,
      password,
      adminEmail: ADMIN_EMAIL,
      seedBase: () => seedDatabase(api.prisma, { email: ADMIN_EMAIL, password }),
    });
    await settleAccounts(api.prisma);
    const summary = await verifySampleData(api.prisma, plan);
    console.table(summary);
  } catch (error) {
    // A half-filled database would only mislead whoever tests with it.
    await api?.close();
    removeDatabase();
    throw error;
  }
  await api.close();
  printAccounts(plan);
}

function printAccounts({ employees }) {
  console.log('Ready. Every account uses the password you set in SAMPLE_DATA_PASSWORD:');
  console.log(`  super_admin         ${ADMIN_EMAIL}`);
  for (const role of ['asset_manager', 'it_support', 'department_manager', 'employee']) {
    console.log(`  ${role.padEnd(18)}  ${employees.find((one) => one.role === role).email}`);
  }
  console.log('Next: node scripts/sample-data/run.mjs start');
}

async function start() {
  assertBuilt(resolve(API_DIR, 'dist/main.js'), resolve(WEB_DIR, '.next/BUILD_ID'));
  for (const port of [API_PORT, WEB_PORT]) {
    if (await portInUse(port)) {
      throw new Error(`Port ${port} is in use: stop the app that is running there first`);
    }
  }
  const { url } = await openDatabase();
  mkdirSync(UPLOAD_DIR, { recursive: true });
  const nextCli = createRequire(resolve(WEB_DIR, 'package.json')).resolve('next/dist/bin/next');
  const servers = [
    [
      'api',
      ['dist/main.js'],
      API_DIR,
      { ...process.env, ...apiEnvironment(url, { NOTIFICATION_JOB_ENABLED: 'true' }) },
    ],
    ['web', [nextCli, 'start', '-p', String(WEB_PORT)], WEB_DIR, process.env],
  ].map(([label, args, cwd, env]) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => process.stdout.write(`[${label}] ${redact(chunk)}`));
    }
    return child;
  });
  const stop = (code) => {
    for (const child of servers) child.kill();
    process.exit(code);
  };
  for (const child of servers) child.on('exit', () => stop(1));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
  console.log(`Open http://localhost:${WEB_PORT} once both servers are up. Ctrl+C stops them.`);
}

function down() {
  const wasRemoved = removeDatabase();
  rmSync(UPLOAD_DIR, { recursive: true, force: true });
  console.log(wasRemoved ? 'Sample database deleted.' : 'There is no sample database.');
}

const COMMANDS = { seed, start, down };

async function main() {
  const [name, ...rest] = process.argv.slice(2);
  if (!Object.hasOwn(COMMANDS, name ?? '') || rest.length > 0) {
    throw new Error('Usage: node scripts/sample-data/run.mjs seed | start | down');
  }
  await COMMANDS[name]();
}

main().catch((error) => {
  console.error(`sample-data: ${redact(error instanceof Error ? error.message : 'failed')}`);
  process.exitCode = 1;
});
