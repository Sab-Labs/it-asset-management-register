import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { configureApp } from '../../src/app-setup';
import { AppModule } from '../../src/app.module';
import { hashPassword } from '../../src/auth/password-hasher';
import { APP_CONFIG, readAppConfig } from '../../src/config/app-config';
import type { AppConfig } from '../../src/config/app-config';
import { PrismaService } from '../../src/database/prisma.service';
import { seedDatabase } from '../../src/database/seed/seed-database';
import { ProbeController } from './probe.controller';
import { clearTestData } from './test-database';

// Synthetic values only; none of these is a real credential.
export const WEB_ORIGIN = 'http://localhost:3000';
export const TEST_PASSWORD = 'synthetic-Passphrase-01';
export const SEED_ADMIN = { email: 'seed-admin@example.test', password: 'synthetic-Seed-Pass-01' };
const TEST_JWT_SECRET = 'test-only-secret-test-only-secret-01';
const UNLIMITED = '100000';

export interface TestApp {
  readonly app: NestExpressApplication;
  readonly server: Server;
  readonly prisma: PrismaService;
  readonly config: AppConfig;
}

export function buildTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const databaseUrl = process.env['TEST_DATABASE_URL'];
  if (databaseUrl === undefined) {
    throw new Error('TEST_DATABASE_URL is not set; the Jest global setup did not run');
  }
  const base = readAppConfig({
    DATABASE_URL: databaseUrl,
    JWT_ACCESS_SECRET: TEST_JWT_SECRET,
    WEB_ORIGIN,
    // Tests talk plain HTTP to an in-process server, so Secure cookies would never be sent back.
    COOKIE_SECURE: 'false',
    RATE_LIMIT_PER_MINUTE: UNLIMITED,
    STRICT_RATE_LIMIT_PER_MINUTE: UNLIMITED,
    // A folder per test process, outside the repository.
    UPLOAD_DIR: join(tmpdir(), `itam-test-uploads-${String(process.pid)}`),
    // Tests run the expiry job directly with a fixed date (NOT-3).
    NOTIFICATION_JOB_ENABLED: 'false',
    // Tests run the rescan directly, with a scanner they control.
    DOCUMENT_RESCAN_ENABLED: 'false',
  });
  return { ...base, ...overrides };
}

/** Builds the real application; `adjust` may replace providers, such as the file scanner. */
export async function createTestApp(
  overrides: Partial<AppConfig> = {},
  adjust: (builder: TestingModuleBuilder) => TestingModuleBuilder = (builder) => builder,
): Promise<TestApp> {
  const config = buildTestConfig(overrides);
  const moduleRef = await adjust(
    Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    })
      .overrideProvider(APP_CONFIG)
      .useValue(config),
  ).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.useLogger(false);
  configureApp(app, config);
  await app.init();
  return { app, server: app.getHttpServer(), prisma: app.get(PrismaService), config };
}

/** Empties the database, then restores roles, permissions and the seeded Super Admin. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await clearTestData(prisma);
  await seedDatabase(prisma, SEED_ADMIN);
}

const hashCache = new Map<string, Promise<string>>();

function hashOnce(password: string): Promise<string> {
  let hash = hashCache.get(password);
  if (hash === undefined) {
    hash = hashPassword(password);
    hashCache.set(password, hash);
  }
  return hash;
}

export interface TestUserOptions {
  readonly email: string;
  readonly password?: string;
  readonly roleCodes?: readonly string[];
  readonly isActive?: boolean;
  readonly mustChangePassword?: boolean;
  readonly temporaryPasswordExpiresAt?: Date;
}

export async function createTestUser(
  prisma: PrismaService,
  options: TestUserOptions,
): Promise<{ id: string; email: string }> {
  const roles = await prisma.role.findMany({
    where: { code: { in: [...(options.roleCodes ?? ['employee'])] } },
    select: { id: true },
  });
  return prisma.user.create({
    data: {
      email: options.email,
      passwordHash: await hashOnce(options.password ?? TEST_PASSWORD),
      isActive: options.isActive ?? true,
      mustChangePassword: options.mustChangePassword ?? false,
      temporaryPasswordExpiresAt: options.temporaryPasswordExpiresAt ?? null,
      userRoles: { create: roles.map((role) => ({ roleId: role.id })) },
    },
    select: { id: true, email: true },
  });
}

/** Signs in and returns an agent that carries the session cookies on later requests. */
export async function signIn(
  server: Server,
  email: string,
  password: string = TEST_PASSWORD,
): Promise<TestAgent> {
  const agent = request.agent(server);
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  if (response.status !== 200) {
    throw new Error(`Test sign-in failed with status ${String(response.status)}`);
  }
  return agent;
}

/** Reads one Set-Cookie header by cookie name: its value and the full attribute string. */
export function readSetCookie(
  response: { headers: Record<string, unknown> },
  name: string,
): { value: string; attributes: string } | undefined {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header.filter((item) => typeof item === 'string') : [];
  const match = cookies.find((cookie) => cookie.startsWith(`${name}=`));
  if (match === undefined) {
    return undefined;
  }
  const value = match.slice(name.length + 1).split(';')[0] ?? '';
  return { value, attributes: match };
}
