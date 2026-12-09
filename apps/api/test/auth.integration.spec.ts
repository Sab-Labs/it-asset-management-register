import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AuthUserRepository } from '../src/auth/auth-user.repository';
import { AuthController } from '../src/auth/auth.controller';
import { ChangePasswordUseCase } from '../src/auth/use-cases/change-password.use-case';
import type { AuthContext } from '../src/common/app-request';
import {
  createTestApp,
  createTestUser,
  readSetCookie,
  resetDatabase,
  signIn,
  TEST_PASSWORD,
} from './support/test-app';
import type { TestApp } from './support/test-app';

const ACCESS = 'itam_access';
const REFRESH = 'itam_refresh';
const NEW_PASSWORD = 'synthetic-Replacement-02';
const EMAIL = 'person@example.test';

const AUTH_ACTIONS = { action: { startsWith: 'auth.' } };

const INVALID_CREDENTIALS = {
  code: 'INVALID_CREDENTIALS',
  message: 'Email or password is incorrect',
};

describe('authentication endpoints', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  function login(email: string, password: string = TEST_PASSWORD): request.Test {
    return request(testApp.server).post('/api/v1/auth/login').send({ email, password });
  }

  /** Signs in without an agent and returns the raw cookie values. */
  async function loginForTokens(email: string): Promise<{ access: string; refresh: string }> {
    const response = await login(email);
    const access = readSetCookie(response, ACCESS)?.value;
    const refresh = readSetCookie(response, REFRESH)?.value;
    if (response.status !== 200 || access === undefined || refresh === undefined) {
      throw new Error('Test login did not return session cookies');
    }
    return { access, refresh };
  }

  function refreshWith(token: string): request.Test {
    return request(testApp.server)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `${REFRESH}=${token}`);
  }

  function meWith(accessToken: string): request.Test {
    return request(testApp.server).get('/api/v1/auth/me').set('Cookie', `${ACCESS}=${accessToken}`);
  }

  function findAudit(action: string): Promise<{ outcome: string; metadata: unknown }[]> {
    return testApp.prisma.auditLog.findMany({
      where: { action },
      select: { outcome: true, metadata: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Seeding writes its own audit row, so auth assertions look only at auth actions. */
  function countAuthAudit(): Promise<number> {
    return testApp.prisma.auditLog.count({ where: AUTH_ACTIONS });
  }

  describe('POST /auth/login', () => {
    it('signs in and returns the user without any credential material', async () => {
      const user = await createTestUser(testApp.prisma, {
        email: EMAIL,
        roleCodes: ['asset_manager'],
      });

      const response = await login(EMAIL);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: user.id,
        email: EMAIL,
        mustChangePassword: false,
        roles: [{ code: 'asset_manager', name: 'Asset Manager' }],
        employee: null,
      });
      const body = response.body as { permissions: string[] };
      expect(body.permissions).toContain('users.read');
      expect(body.permissions).toEqual([...body.permissions].sort());
      expect(Object.keys(response.body as object).sort()).toEqual([
        'email',
        'employee',
        'id',
        'mustChangePassword',
        'permissions',
        'roles',
      ]);
      expect(response.text).not.toMatch(/password_hash|passwordHash|argon2|tokenVersion/i);
    });

    it('sets HttpOnly, SameSite=Strict cookies and scopes the refresh cookie to auth', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });

      const response = await login(EMAIL);

      const access = readSetCookie(response, ACCESS);
      const refresh = readSetCookie(response, REFRESH);
      expect(access?.attributes).toMatch(/; Path=\/;/);
      expect(access?.attributes).toMatch(/HttpOnly/);
      expect(access?.attributes).toMatch(/SameSite=Strict/);
      expect(access?.attributes).toMatch(/Max-Age=900/);
      expect(refresh?.attributes).toMatch(/; Path=\/api\/v1\/auth;/);
      expect(refresh?.attributes).toMatch(/HttpOnly/);
      expect(refresh?.attributes).toMatch(/SameSite=Strict/);
      expect(refresh?.attributes).toMatch(/Max-Age=604800/);
      // The tokens travel only in cookies, never in the body.
      expect(response.text).not.toContain(access?.value);
      expect(response.text).not.toContain(refresh?.value);
    });

    it('marks the cookies Secure when configured for HTTPS', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const secure = await createTestApp({ isCookieSecure: true });
      try {
        const response = await request(secure.server)
          .post('/api/v1/auth/login')
          .send({ email: EMAIL, password: TEST_PASSWORD });

        expect(readSetCookie(response, ACCESS)?.attributes).toMatch(/Secure/);
        expect(readSetCookie(response, REFRESH)?.attributes).toMatch(/Secure/);
      } finally {
        await secure.app.close();
      }
    });

    it('stores only a hash of the refresh token', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });

      const { refresh } = await loginForTokens(EMAIL);

      const stored = await testApp.prisma.refreshToken.findMany();
      expect(stored).toHaveLength(1);
      expect(stored[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(stored[0]?.tokenHash).not.toBe(refresh);
    });

    it('treats the email as case-insensitive', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });

      expect((await login('PERSON@Example.Test')).status).toBe(200);
    });

    it('gives the same answer for every kind of failure and sets no cookie', async () => {
      await createTestUser(testApp.prisma, { email: 'active@example.test' });
      await createTestUser(testApp.prisma, { email: 'inactive@example.test', isActive: false });
      await createTestUser(testApp.prisma, {
        email: 'expired@example.test',
        mustChangePassword: true,
        temporaryPasswordExpiresAt: new Date(Date.now() - 1000),
      });
      const locked = await createTestUser(testApp.prisma, { email: 'locked@example.test' });
      await testApp.prisma.user.update({
        where: { id: locked.id },
        data: { lockedUntil: new Date(Date.now() + 60_000) },
      });

      const responses = [
        await login('nobody@example.test'),
        await login('active@example.test', 'synthetic-wrong-pass'),
        await login('inactive@example.test'),
        await login('expired@example.test'),
        await login('locked@example.test'),
      ];

      for (const response of responses) {
        expect(response.status).toBe(401);
        expect(response.body).toMatchObject(INVALID_CREDENTIALS);
        expect(response.headers['set-cookie']).toBeUndefined();
      }
      expect(await testApp.prisma.refreshToken.count()).toBe(0);
      const reasons = (await findAudit('auth.login')).map((row) => row.metadata);
      expect(reasons).toEqual([
        { reason: 'unknown_user' },
        { reason: 'wrong_password' },
        { reason: 'inactive' },
        { reason: 'temporary_password_expired' },
        { reason: 'locked' },
      ]);
    });

    it('accepts a temporary password that has not expired yet', async () => {
      await createTestUser(testApp.prisma, {
        email: EMAIL,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: new Date(Date.now() + 60_000),
      });

      const response = await login(EMAIL);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ mustChangePassword: true });
    });

    it('locks the account after five wrong passwords, even for the right one', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });

      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect((await login(EMAIL, 'synthetic-wrong-pass')).status).toBe(401);
      }
      const afterLock = await login(EMAIL);

      expect(afterLock.status).toBe(401);
      expect(afterLock.body).toMatchObject(INVALID_CREDENTIALS);
      const stored = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      const lockedForMs = (stored.lockedUntil?.getTime() ?? 0) - Date.now();
      expect(lockedForMs).toBeGreaterThan(14 * 60_000);
      expect(lockedForMs).toBeLessThanOrEqual(15 * 60_000);
      expect(await findAudit('auth.lockout')).toEqual([
        { outcome: 'SUCCESS', metadata: { failedAttempts: 5 } },
      ]);
    });

    it('leaves updatedAt alone when signing in, failing or locking', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const before = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });

      await login(EMAIL);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await login(EMAIL, 'synthetic-wrong-pass');
      }

      const after = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(after.lastLoginAt).not.toBeNull();
      expect(after.lockedUntil).not.toBeNull();
      expect(after.updatedAt).toEqual(before.updatedAt);
    });

    it('does not lock after four wrong passwords, and a success resets the count', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });

      for (let attempt = 0; attempt < 4; attempt += 1) {
        await login(EMAIL, 'synthetic-wrong-pass');
      }
      expect((await login(EMAIL)).status).toBe(200);

      const stored = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(stored.failedLoginCount).toBe(0);
      expect(stored.lockedUntil).toBeNull();
      expect(stored.lastLoginAt).not.toBeNull();
    });

    it('lets the user back in once the lock has passed', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      await testApp.prisma.user.update({
        where: { id: user.id },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });

      expect((await login(EMAIL)).status).toBe(200);
    });

    it.each([
      ['a missing password', { email: EMAIL }],
      ['an empty password', { email: EMAIL, password: '' }],
      ['a password over the maximum length', { email: EMAIL, password: 'x'.repeat(129) }],
      ['a malformed email', { email: 'not-an-email', password: TEST_PASSWORD }],
      ['a non-string email', { email: { $ne: '' }, password: TEST_PASSWORD }],
      ['an unknown field', { email: EMAIL, password: TEST_PASSWORD, isActive: true }],
    ])('rejects %s before any lookup', async (_label, body) => {
      await createTestUser(testApp.prisma, { email: EMAIL });

      const response = await request(testApp.server).post('/api/v1/auth/login').send(body);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await countAuthAudit()).toBe(0);
    });

    it('accepts a password of exactly the maximum length as a normal failed attempt', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });

      expect((await login(EMAIL, 'x'.repeat(128))).status).toBe(401);
    });

    it('records each attempt without the email or password that was typed', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });

      await login('typed-secret@example.test', 'synthetic-wrong-pass');
      await login(EMAIL);

      const rows = await testApp.prisma.auditLog.findMany({
        where: AUTH_ACTIONS,
        orderBy: { createdAt: 'asc' },
      });
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ action: 'auth.login', outcome: 'FAILURE', actorId: null });
      expect(rows[1]).toMatchObject({
        action: 'auth.login',
        outcome: 'SUCCESS',
        actorId: user.id,
        entityType: 'user',
        entityId: user.id,
      });
      expect(rows[1]?.traceId).toMatch(/^[0-9a-f-]{36}$/);
      const dump = JSON.stringify(rows);
      expect(dump).not.toContain('typed-secret');
      expect(dump).not.toContain('synthetic-wrong-pass');
      expect(dump).not.toContain(TEST_PASSWORD);
    });
  });

  describe('GET /auth/me', () => {
    it('returns the signed-in user with their employee record', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const department = await testApp.prisma.department.create({
        data: { code: 'IT', name: 'Information Technology' },
      });
      const employee = await testApp.prisma.employee.create({
        data: {
          userId: user.id,
          employeeCode: 'E-001',
          fullName: 'Synthetic Person',
          email: EMAIL,
          departmentId: department.id,
        },
      });
      const agent = await signIn(testApp.server, EMAIL);

      const response = await agent.get('/api/v1/auth/me');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: user.id,
        roles: [{ code: 'employee', name: 'Employee' }],
        employee: {
          id: employee.id,
          employeeCode: 'E-001',
          fullName: 'Synthetic Person',
          departmentId: department.id,
          departmentName: 'Information Technology',
        },
      });
    });

    it('reports an employee without a department', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      await testApp.prisma.employee.create({
        data: {
          userId: user.id,
          employeeCode: 'E-002',
          fullName: 'Synthetic Person',
          email: EMAIL,
        },
      });
      const agent = await signIn(testApp.server, EMAIL);

      const response = await agent.get('/api/v1/auth/me');

      expect(response.body).toMatchObject({
        employee: { departmentId: null, departmentName: null },
      });
    });

    it('refuses a request without a session', async () => {
      const response = await request(testApp.server).get('/api/v1/auth/me');

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    });

    it('refuses a token whose payload was altered', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const admin = await testApp.prisma.user.findFirstOrThrow({
        where: { NOT: { id: user.id } },
      });
      const { access } = await loginForTokens(EMAIL);
      const [header = '', , signature = ''] = access.split('.');
      const forgedPayload = Buffer.from(
        JSON.stringify({ sub: admin.id, ver: 0, exp: Math.floor(Date.now() / 1000) + 600 }),
      ).toString('base64url');

      const response = await meWith(`${header}.${forgedPayload}.${signature}`);

      expect(response.status).toBe(401);
    });

    it('refuses an unsigned token that claims alg none', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const encode = (value: object): string =>
        Buffer.from(JSON.stringify(value)).toString('base64url');
      const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
        sub: user.id,
        ver: 0,
        exp: Math.floor(Date.now() / 1000) + 600,
      })}.`;

      expect((await meWith(unsigned)).status).toBe(401);
    });

    it('refuses a token signed with another key', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const foreign = await new JwtService().signAsync(
        { ver: 0 },
        {
          subject: user.id,
          secret: 'another-synthetic-secret-another-01',
          algorithm: 'HS256',
          expiresIn: 600,
        },
      );

      expect((await meWith(foreign)).status).toBe(401);
    });

    it('refuses an expired token', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const expired = await testApp.app
        .get(JwtService)
        .signAsync({ ver: 0 }, { subject: user.id, expiresIn: -10 });

      expect((await meWith(expired)).status).toBe(401);
    });

    it('accepts a token it issued itself, as a control for the refusals above', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const valid = await testApp.app.get(JwtService).signAsync({ ver: 0 }, { subject: user.id });

      expect((await meWith(valid)).status).toBe(200);
    });

    it('ends the session on the next request after the user is deactivated', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const agent = await signIn(testApp.server, EMAIL);
      expect((await agent.get('/api/v1/auth/me')).status).toBe(200);

      await testApp.prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

      expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
    });

    it('ends the session when the token version moves on', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const agent = await signIn(testApp.server, EMAIL);

      await testApp.prisma.user.update({
        where: { id: user.id },
        data: { tokenVersion: { increment: 1 } },
      });

      expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates the refresh token and issues a working session', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const first = await loginForTokens(EMAIL);

      const response = await refreshWith(first.refresh);

      expect(response.status).toBe(204);
      const access = readSetCookie(response, ACCESS)?.value ?? '';
      const refresh = readSetCookie(response, REFRESH)?.value;
      expect(refresh).toBeDefined();
      expect(refresh).not.toBe(first.refresh);
      expect((await meWith(access)).status).toBe(200);
      const stored = await testApp.prisma.refreshToken.findMany({ orderBy: { createdAt: 'asc' } });
      expect(stored).toHaveLength(2);
      expect(stored[0]?.revokedAt).not.toBeNull();
      expect(stored[0]?.replacedById).toBe(stored[1]?.id);
      expect(stored[1]?.familyId).toBe(stored[0]?.familyId);
      expect(stored[1]?.revokedAt).toBeNull();
    });

    it.each([
      ['no cookie', undefined],
      ['an unknown token', 'synthetic-unknown-token'],
    ])('refuses %s and clears the cookies', async (_label, token) => {
      const call = request(testApp.server).post('/api/v1/auth/refresh');
      const response = await (token === undefined
        ? call
        : call.set('Cookie', `${REFRESH}=${token}`));

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'SESSION_EXPIRED' });
      expect(readSetCookie(response, ACCESS)?.value).toBe('');
      expect(readSetCookie(response, REFRESH)?.value).toBe('');
    });

    it('refuses a just-rotated token without ending the new session', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const first = await loginForTokens(EMAIL);
      const rotated = await refreshWith(first.refresh);
      const second = readSetCookie(rotated, REFRESH)?.value ?? '';

      const replay = await refreshWith(first.refresh);

      expect(replay.status).toBe(401);
      expect((await refreshWith(second)).status).toBe(204);
      expect(await findAudit('auth.refresh_reuse_detected')).toEqual([]);
    });

    it('ends the whole token family when an old token is replayed later', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const first = await loginForTokens(EMAIL);
      const rotated = await refreshWith(first.refresh);
      const second = readSetCookie(rotated, REFRESH)?.value ?? '';
      await testApp.prisma.refreshToken.updateMany({
        where: { NOT: { revokedAt: null } },
        data: { revokedAt: new Date(Date.now() - 60_000) },
      });

      const replay = await refreshWith(first.refresh);

      expect(replay.status).toBe(401);
      expect(replay.body).toMatchObject({ code: 'SESSION_EXPIRED' });
      const stolenSession = await refreshWith(second);
      expect(stolenSession.status).toBe(401);
      expect(await testApp.prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
      const audit = await findAudit('auth.refresh_reuse_detected');
      expect(audit).toHaveLength(1);
      expect(audit[0]?.outcome).toBe('FAILURE');
    });

    it('leaves the sessions of other devices alone when one family is ended', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const laptop = await loginForTokens(EMAIL);
      const phone = await loginForTokens(EMAIL);
      await refreshWith(laptop.refresh);
      await testApp.prisma.refreshToken.updateMany({
        where: { NOT: { revokedAt: null } },
        data: { revokedAt: new Date(Date.now() - 60_000) },
      });

      await refreshWith(laptop.refresh);

      expect((await refreshWith(phone.refresh)).status).toBe(204);
    });

    it('refuses an expired refresh token', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const { refresh } = await loginForTokens(EMAIL);
      await testApp.prisma.refreshToken.updateMany({
        // The table requires expires_at to be after created_at, so both move into the past.
        data: {
          createdAt: new Date(Date.now() - 3_600_000),
          expiresAt: new Date(Date.now() - 1000),
        },
      });

      expect((await refreshWith(refresh)).status).toBe(401);
    });

    it('refuses to refresh for a deactivated user', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const { refresh } = await loginForTokens(EMAIL);
      await testApp.prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

      expect((await refreshWith(refresh)).status).toBe(401);
    });

    it('lets only one of two simultaneous refreshes win', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const { refresh } = await loginForTokens(EMAIL);

      const statuses = (await Promise.all([refreshWith(refresh), refreshWith(refresh)])).map(
        (response) => response.status,
      );

      expect(statuses.sort()).toEqual([204, 401]);
      expect(await testApp.prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(1);
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the refresh token, clears the cookies and records it once', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const { refresh } = await loginForTokens(EMAIL);
      const logout = (): request.Test =>
        request(testApp.server).post('/api/v1/auth/logout').set('Cookie', `${REFRESH}=${refresh}`);

      const response = await logout();
      const again = await logout();

      expect(response.status).toBe(204);
      expect(readSetCookie(response, ACCESS)?.value).toBe('');
      expect(readSetCookie(response, REFRESH)?.value).toBe('');
      expect(readSetCookie(response, REFRESH)?.attributes).toMatch(/Path=\/api\/v1\/auth/);
      expect(again.status).toBe(204);
      expect((await refreshWith(refresh)).status).toBe(401);
      expect(await findAudit('auth.logout')).toHaveLength(1);
      // A token ended by logout is expired, not stolen.
      expect(await findAudit('auth.refresh_reuse_detected')).toEqual([]);
    });

    it.each([
      ['no cookie', undefined],
      ['an unknown token', 'synthetic-unknown-token'],
    ])('succeeds quietly with %s', async (_label, token) => {
      const call = request(testApp.server).post('/api/v1/auth/logout');
      const response = await (token === undefined
        ? call
        : call.set('Cookie', `${REFRESH}=${token}`));

      expect(response.status).toBe(204);
      expect(await countAuthAudit()).toBe(0);
    });
  });

  describe('POST /auth/change-password', () => {
    it('changes the password, keeps this session and ends the others', async () => {
      const user = await createTestUser(testApp.prisma, { email: EMAIL });
      const otherDevice = await loginForTokens(EMAIL);
      const agent = await signIn(testApp.server, EMAIL);

      const response = await agent
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

      expect(response.status).toBe(204);
      expect((await agent.get('/api/v1/auth/me')).status).toBe(200);
      expect((await meWith(otherDevice.access)).status).toBe(401);
      expect((await refreshWith(otherDevice.refresh)).status).toBe(401);
      expect((await login(EMAIL)).status).toBe(401);
      expect((await login(EMAIL, NEW_PASSWORD)).status).toBe(200);
      const stored = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(stored.passwordChangedAt).not.toBeNull();
      expect(stored.tokenVersion).toBe(1);
      const audit = await testApp.prisma.auditLog.findMany({
        where: { action: 'auth.password_change' },
      });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ outcome: 'SUCCESS', actorId: user.id });
      const dump = JSON.stringify(await testApp.prisma.auditLog.findMany());
      expect(dump).not.toContain(TEST_PASSWORD);
      expect(dump).not.toContain(NEW_PASSWORD);
      expect(dump).not.toContain(otherDevice.refresh);
    });

    it('refuses a wrong current password and records the failure', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const agent = await signIn(testApp.server, EMAIL);

      const response = await agent
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: 'synthetic-wrong-pass', newPassword: NEW_PASSWORD });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'INVALID_CURRENT_PASSWORD' });
      expect(await findAudit('auth.password_change')).toEqual([
        { outcome: 'FAILURE', metadata: { reason: 'wrong_current_credential' } },
      ]);
      expect((await login(EMAIL)).status).toBe(200);
    });

    it.each([
      ['shorter than 12 characters', 'Sh0rt-pass!'],
      ['a common password', 'password1234'],
      ['built from the email name', 'person-person-1'],
    ])('refuses a new password that is %s', async (_label, newPassword) => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const agent = await signIn(testApp.server, EMAIL);

      const response = await agent
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: TEST_PASSWORD, newPassword });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'WEAK_PASSWORD' });
      expect((await login(EMAIL)).status).toBe(200);
    });

    it('refuses to reuse the current password', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const agent = await signIn(testApp.server, EMAIL);

      const response = await agent
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'PASSWORD_UNCHANGED' });
    });

    it.each([
      ['a missing field', { currentPassword: TEST_PASSWORD }],
      ['an over-long password', { currentPassword: TEST_PASSWORD, newPassword: 'x'.repeat(129) }],
      [
        'an attempt to set other fields',
        { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD, mustChangePassword: false },
      ],
    ])('rejects %s', async (_label, body) => {
      await createTestUser(testApp.prisma, { email: EMAIL });
      const agent = await signIn(testApp.server, EMAIL);

      const response = await agent.post('/api/v1/auth/change-password').send(body);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('refuses a request without a session', async () => {
      const response = await request(testApp.server)
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

      expect(response.status).toBe(401);
    });
  });

  describe('session details', () => {
    it('lists several roles in a stable order', async () => {
      await createTestUser(testApp.prisma, {
        email: EMAIL,
        roleCodes: ['it_support', 'asset_manager'],
      });

      const response = await login(EMAIL);

      expect(
        (response.body as { roles: { code: string }[] }).roles.map((role) => role.code),
      ).toEqual(['asset_manager', 'it_support']);
    });

    it('stores a truncated user agent and the caller address with the session', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL });

      await login(EMAIL).set('User-Agent', 'a'.repeat(300));

      const stored = await testApp.prisma.refreshToken.findFirstOrThrow();
      expect(stored.userAgent).toBe('a'.repeat(256));
      expect(stored.ipAddress).toBe('127.0.0.1');
    });
  });

  describe('a user that disappears between the guard and the handler', () => {
    const ghost: AuthContext = {
      userId: randomUUID(),
      email: 'ghost@example.test',
      roleCodes: [],
      permissions: new Set(),
      mustChangePassword: false,
      employeeId: undefined,
      departmentId: undefined,
    };
    const origin = { traceId: undefined, ipAddress: undefined, userAgent: undefined };

    it('is reported as unauthenticated by me', async () => {
      expect(
        await testApp.app.get(AuthUserRepository).findCurrentUser(ghost.userId),
      ).toBeUndefined();
      await expect(testApp.app.get(AuthController).getCurrentUser(ghost)).rejects.toMatchObject({
        code: 'UNAUTHENTICATED',
      });
    });

    it('is reported as unauthenticated by change-password', async () => {
      const attempt = testApp.app
        .get(ChangePasswordUseCase)
        .execute(ghost, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD }, origin);

      await expect(attempt).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    });
  });

  describe('forced password change', () => {
    it('allows only me, change-password and logout until the password is changed', async () => {
      await createTestUser(testApp.prisma, {
        email: EMAIL,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: new Date(Date.now() + 60_000),
      });
      const agent = await signIn(testApp.server, EMAIL);

      const blocked = await agent.get('/api/v1/probe/authenticated');
      expect(blocked.status).toBe(403);
      expect(blocked.body).toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
      const me = await agent.get('/api/v1/auth/me');
      expect(me.status).toBe(200);
      expect(me.body).toMatchObject({ mustChangePassword: true });

      const change = await agent
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

      expect(change.status).toBe(204);
      expect((await agent.get('/api/v1/probe/authenticated')).status).toBe(200);
      const stored = await testApp.prisma.user.findFirstOrThrow({ where: { email: EMAIL } });
      expect(stored.mustChangePassword).toBe(false);
      expect(stored.temporaryPasswordExpiresAt).toBeNull();
    });

    it('lets a user with a pending change sign out', async () => {
      await createTestUser(testApp.prisma, { email: EMAIL, mustChangePassword: true });
      const agent = await signIn(testApp.server, EMAIL);

      expect((await agent.post('/api/v1/auth/logout')).status).toBe(204);
    });

    it('forces the seeded Super Admin to change the seed password', async () => {
      const response = await request(testApp.server)
        .post('/api/v1/auth/login')
        .send({ email: 'seed-admin@example.test', password: 'synthetic-Seed-Pass-01' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        mustChangePassword: true,
        roles: [{ code: 'super_admin' }],
      });
    });
  });
});
