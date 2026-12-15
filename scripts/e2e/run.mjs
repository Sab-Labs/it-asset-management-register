// End-to-end checks over HTTP against the built API and web app (docs/test-plan.md section 7).
//
// Runs on a throwaway database named after the configured one with an `_e2e` suffix, seeded with a
// synthetic Super Admin whose password exists only in this process. Development data and .env
// secrets are never changed. Build first: `npm run build`, then `npm run e2e`.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { Results, WEB_ORIGIN } from './lib.mjs';
import { runSignOut, runWeek1 } from './week-1.mjs';
import { runAssets } from './week-2-assets.mjs';
import { runAllocation } from './week-2-allocation.mjs';
import { runDocuments } from './week-2-documents.mjs';
import { runReturns } from './week-2-returns.mjs';
import { runSettings } from './week-2-settings.mjs';
import { runTransfers } from './week-3-transfers.mjs';
import { runWarranty } from './week-3-warranty.mjs';
import { runMaintenance } from './week-3-maintenance.mjs';
import { runRetirement } from './week-3-retirement.mjs';
import { runDepreciation } from './week-3-depreciation.mjs';
import { runNotifications } from './week-3-notifications.mjs';
import { runDashboard } from './week-4-dashboard.mjs';
import { runReports } from './week-4-reports.mjs';
import { runAuditLog } from './week-4-audit-log.mjs';
import { runPageStatus } from './page-status.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const apiDir = resolve(root, 'apps/api');
const webDir = resolve(root, 'apps/web');
const API_PORT = 3001; // The web build's /api rewrite points here (apps/web/next.config.ts).
const WEB_PORT = 3000;
const ADMIN_EMAIL = 'e2e-admin@example.test';
const E2E_SUFFIX = '_e2e';

function fail(message) {
  console.error(`e2e: ${message}`);
  process.exit(2);
}

function e2eDatabaseUrl() {
  const envFile = resolve(root, '.env');
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  const configured = process.env['DATABASE_URL'] ?? fromFile['DATABASE_URL'];
  if (configured === undefined) fail('DATABASE_URL is not set (see README.md, "Setup").');
  const url = new URL(configured);
  const name = url.pathname.replace(/^\//, '');
  url.pathname = `/${name.endsWith(E2E_SUFFIX) ? name : `${name}${E2E_SUFFIX}`}`;
  return url.toString();
}

function portInUse(port) {
  return new Promise((done) => {
    const socket = connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
  });
}

function runStep(label, args, options) {
  const result = spawnSync(process.execPath, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    ...options,
  });
  if (result.status !== 0) {
    // Output from Prisma and the seed holds no secrets; the password is passed only in the environment.
    console.error(result.stdout, result.stderr);
    fail(`${label} failed`);
  }
}

function startServer(label, args, options) {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  const output = [];
  child.stdout.on('data', (chunk) => output.push(String(chunk)));
  child.stderr.on('data', (chunk) => output.push(String(chunk)));
  return { label, child, output };
}

function stopServer(server) {
  if (server.child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(server.child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    server.child.kill('SIGTERM');
  }
}

async function waitFor(url, servers, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const server of servers) {
      if (server.child.exitCode !== null) {
        console.error(server.output.join(''));
        fail(`${server.label} exited during start-up`);
      }
    }
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  fail(`timed out waiting for ${url}`);
}

async function checkAuditRows(results, databaseUrl, initialPassword) {
  const require = createRequire(resolve(apiDir, 'package.json'));
  const { createPrismaClient } = require(resolve(apiDir, 'dist/database/create-prisma-client.js'));
  const prisma = createPrismaClient(databaseUrl);
  try {
    results.start('Audit log');
    const rows = await prisma.auditLog.findMany();
    const byAction = new Map();
    for (const row of rows)
      byAction.set(
        `${row.action} ${row.outcome}`,
        (byAction.get(`${row.action} ${row.outcome}`) ?? 0) + 1,
      );
    for (const [key, count] of [...byAction].sort()) console.log(`  ${key}: ${count}`);
    const serialized = JSON.stringify(rows);
    results.check(
      'no audit row contains the admin password',
      !serialized.includes(initialPassword),
    );
    results.check(
      'no audit row has a password field',
      !/"(password|passwordHash|temporaryPassword)"/i.test(serialized),
    );
    results.check(
      'every audit row except the seed has a trace id',
      rows.every((row) => row.traceId !== null || row.action === 'user.seeded'),
    );
    results.check('failed sign-ins are audited', (byAction.get('auth.login FAILURE') ?? 0) >= 2);
    results.check(
      'the two settings changes are each audited once',
      byAction.get('settings.update SUCCESS') === 2,
    );
    results.check(
      'the two asset registrations and two status changes are each audited once',
      byAction.get('asset.create SUCCESS') === 2 && byAction.get('asset.status SUCCESS') === 2,
    );
    results.check('the export is audited exactly once', byAction.get('asset.export SUCCESS') === 1);
    results.check(
      // One allocation in the allocation scenario and one in the transfers scenario.
      'each allocation and its acknowledgement are audited exactly once',
      byAction.get('assignment.create SUCCESS') === 2 &&
        byAction.get('assignment.acknowledge SUCCESS') === 2,
    );
    results.check(
      'the return, its acknowledgement and inspection are each audited once',
      byAction.get('return.create SUCCESS') === 1 &&
        byAction.get('return.acknowledge SUCCESS') === 1 &&
        byAction.get('return.inspect SUCCESS') === 1,
    );
    results.check(
      'the upload is audited exactly once',
      byAction.get('asset.document.upload SUCCESS') === 1,
    );
    results.check(
      'the two transfers and the acknowledgement are each audited once',
      byAction.get('transfer.create SUCCESS') === 2 &&
        byAction.get('transfer.acknowledge SUCCESS') === 1,
    );
    results.check(
      'the AMC contract is audited exactly once, and the refused ones not at all',
      byAction.get('amc.create SUCCESS') === 1 && !byAction.has('amc.update SUCCESS'),
    );
    results.check(
      'each maintenance step is audited exactly once, and the refused ones not at all',
      ['create', 'assign', 'start', 'pause', 'resume', 'complete'].every(
        (step) => byAction.get(`maintenance.${step} SUCCESS`) === 1,
      ) && !byAction.has('maintenance.cancel SUCCESS'),
    );
    results.check(
      'the retirement and the later disposal are each audited exactly once',
      byAction.get('asset.retire SUCCESS') === 1 && byAction.get('asset.disposal SUCCESS') === 1,
    );
    results.check(
      'the depreciation settings are audited exactly once, and the refused ones not at all',
      byAction.get('asset.depreciation SUCCESS') === 1,
    );
    results.check(
      'reading and marking notifications leave no audit rows (NOT-4)',
      ![...byAction.keys()].some((key) => key.startsWith('notification')),
    );
    results.check(
      'the CSV and Excel report downloads are each audited, and the refused one not at all',
      byAction.get('report.export SUCCESS') === 2,
    );
    results.check(
      'reading the audit log wrote no audit row of its own (AUD-3)',
      ![...byAction.keys()].some((key) => key.startsWith('audit')),
    );
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  if (
    !existsSync(resolve(apiDir, 'dist/main.js')) ||
    !existsSync(resolve(webDir, '.next/BUILD_ID'))
  ) {
    fail('build output is missing; run `npm run build` first.');
  }
  for (const port of [API_PORT, WEB_PORT]) {
    if (await portInUse(port)) fail(`port ${port} is in use; stop the dev servers first.`);
  }

  const databaseUrl = e2eDatabaseUrl();
  const initialPassword = `E2e-${randomBytes(15).toString('base64url')}!1a`;
  const apiRequire = createRequire(resolve(apiDir, 'package.json'));
  const prismaCli = apiRequire.resolve('prisma/build/index.js');
  const webRequire = createRequire(resolve(webDir, 'package.json'));
  const nextCli = webRequire.resolve('next/dist/bin/next');
  // Uploads go to a throwaway folder that is removed afterwards (DOC-2).
  const uploadDir = join(tmpdir(), `itam-e2e-uploads-${randomBytes(6).toString('hex')}`);
  const apiEnv = { ...process.env, DATABASE_URL: databaseUrl, UPLOAD_DIR: uploadDir };

  console.log('e2e: resetting the throwaway database and seeding a synthetic admin');
  runStep(
    'database reset',
    [prismaCli, 'migrate', 'reset', '--force', '--config', 'prisma7.config.ts'],
    { cwd: apiDir, env: apiEnv },
  );
  runStep('seed', ['dist/database/seed/run-seed.js'], {
    cwd: apiDir,
    env: { ...apiEnv, SEED_ADMIN_EMAIL: ADMIN_EMAIL, SEED_ADMIN_PASSWORD: initialPassword },
  });

  const servers = [
    startServer('API', ['dist/main.js'], { cwd: apiDir, env: apiEnv }),
    startServer('web', [nextCli, 'start', '-p', String(WEB_PORT)], {
      cwd: webDir,
      env: process.env,
    }),
  ];
  const results = new Results();
  try {
    await waitFor(`${WEB_ORIGIN}/api/v1/health`, servers);
    const state = await runWeek1({
      results,
      adminEmail: ADMIN_EMAIL,
      adminInitialPassword: initialPassword,
    });
    await runSettings({ results, admin: state.admin, roleClients: state.roleClients });
    await runAssets({ results, admin: state.admin, roleClients: state.roleClients });
    await runDocuments({ results, roleClients: state.roleClients });
    await runAllocation({ results, admin: state.admin, roleClients: state.roleClients });
    await runReturns({ results, admin: state.admin, roleClients: state.roleClients });
    await runTransfers({ results, admin: state.admin, roleClients: state.roleClients });
    await runWarranty({ results, admin: state.admin, roleClients: state.roleClients });
    await runMaintenance({ results, admin: state.admin, roleClients: state.roleClients });
    await runRetirement({ results, admin: state.admin, roleClients: state.roleClients });
    await runDepreciation({ results, roleClients: state.roleClients });
    await runNotifications({ results, roleClients: state.roleClients });
    await runDashboard({ results, roleClients: state.roleClients });
    await runReports({ results, admin: state.admin, roleClients: state.roleClients });
    await runAuditLog({ results, admin: state.admin, roleClients: state.roleClients });
    await runPageStatus({ results, admin: state.admin });
    await runSignOut({ results, admin: state.admin });
    await checkAuditRows(results, databaseUrl, initialPassword);
  } catch (error) {
    results.check(
      'scenarios ran to the end',
      false,
      error instanceof Error ? error.message : String(error),
    );
  } finally {
    for (const server of servers) stopServer(server);
    rmSync(uploadDir, { recursive: true, force: true });
  }

  console.log(`\n${results.passed}/${results.items.length} checks passed`);
  for (const item of results.failed) console.log(`FAILED: [${item.section}] ${item.name}`);
  process.exitCode = results.failed.length === 0 ? 0 : 1;
}

await main();
