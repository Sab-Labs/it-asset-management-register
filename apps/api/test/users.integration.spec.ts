import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import {
  createTestApp,
  createTestUser,
  resetDatabase,
  signIn,
  TEST_PASSWORD,
} from './support/test-app';
import type { TestApp } from './support/test-app';
import type { AuthContext } from '../src/common/app-request';
import { SetUserRolesUseCase } from '../src/users/use-cases/set-user-roles.use-case';
import { SetUserStatusUseCase } from '../src/users/use-cases/set-user-status.use-case';

const TEMP_PASSWORD = 'synthetic-Temporary-03';
const ADMIN_EMAIL = 'admin@example.test';
const NO_ORIGIN = { traceId: undefined, ipAddress: undefined, userAgent: undefined };

/** The context the auth guard would have built for a Super Admin a moment ago. */
function superAdminContext(userId: string): AuthContext {
  return {
    userId,
    email: ADMIN_EMAIL,
    roleCodes: ['super_admin'],
    permissions: new Set(['admin.users.manage', 'admin.roles.assign', 'users.read']),
    mustChangePassword: false,
    employeeId: undefined,
    departmentId: undefined,
  };
}

const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];

interface UserBody {
  id: string;
  email: string;
  isActive: boolean;
  mustChangePassword: boolean;
  isLocked: boolean;
  roles: { code: string; name: string }[];
  employee: { contactNumber: string | null } | null;
  updatedAt: string;
}

interface ListBody {
  items: UserBody[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

describe('user management endpoints', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let adminId: string;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    const created = await createTestUser(testApp.prisma, {
      email: ADMIN_EMAIL,
      roleCodes: ['super_admin'],
    });
    adminId = created.id;
    admin = await signIn(testApp.server, ADMIN_EMAIL);
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  async function createTarget(
    email = 'target@example.test',
    roleCodes: string[] = ['employee'],
  ): Promise<UserBody> {
    const created = await createTestUser(testApp.prisma, { email, roleCodes });
    const response = await admin.get(`/api/v1/users/${created.id}`);
    return response.body as UserBody;
  }

  function countAudit(action: string): Promise<number> {
    return testApp.prisma.auditLog.count({ where: { action } });
  }

  describe('who may call what', () => {
    const someId = randomUUID();
    const endpoints: [string, 'get' | 'post' | 'patch' | 'put', string, string[]][] = [
      ['list users', 'get', '/api/v1/users', ['super_admin', 'asset_manager']],
      ['read a user', 'get', `/api/v1/users/${someId}`, ['super_admin', 'asset_manager']],
      ['create a user', 'post', '/api/v1/users', ['super_admin']],
      ['update a user', 'patch', `/api/v1/users/${someId}`, ['super_admin']],
      ['change a status', 'patch', `/api/v1/users/${someId}/status`, ['super_admin']],
      ['change roles', 'put', `/api/v1/users/${someId}/roles`, ['super_admin']],
      ['reset a password', 'post', `/api/v1/users/${someId}/reset-password`, ['super_admin']],
      ['list roles', 'get', '/api/v1/roles', ['super_admin']],
      ['read own profile', 'get', '/api/v1/profile', ROLE_CODES],
    ];
    const cases = endpoints.flatMap(([label, method, path, allowed]) =>
      ROLE_CODES.map((roleCode): [string, string, typeof method, string, boolean] => [
        roleCode,
        label,
        method,
        path,
        allowed.includes(roleCode),
      ]),
    );

    it.each(cases)('%s trying to %s', async (roleCode, _label, method, path, isAllowed) => {
      await createTestUser(testApp.prisma, { email: 'caller@example.test', roleCodes: [roleCode] });
      const agent = await signIn(testApp.server, 'caller@example.test');

      const response = await agent[method](path);

      if (isAllowed) {
        // Past the permission check: the empty body or unknown id is refused for its own reason.
        expect([200, 400, 404]).toContain(response.status);
      } else {
        expect(response.status).toBe(403);
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      }
    });

    it.each(endpoints)('nobody can %s without a session', async (_label, method, path) => {
      const response = await request(testApp.server)[method](path);

      expect(response.status).toBe(401);
    });
  });

  describe('GET /users', () => {
    it('returns users without any credential fields', async () => {
      await createTarget();

      const response = await admin.get('/api/v1/users');

      expect(response.status).toBe(200);
      const body = response.body as ListBody;
      expect(body).toMatchObject({ page: 1, pageSize: 20, totalItems: 3, totalPages: 1 });
      expect(body.items.map((user) => user.email)).toEqual([
        ADMIN_EMAIL,
        'seed-admin@example.test',
        'target@example.test',
      ]);
      expect(Object.keys(body.items[0] ?? {}).sort()).toEqual([
        'createdAt',
        'email',
        'employee',
        'id',
        'isActive',
        'isLocked',
        'lastLoginAt',
        'mustChangePassword',
        'roles',
        'updatedAt',
      ]);
      expect(response.text).not.toMatch(/passwordHash|password_hash|argon2|tokenVersion/i);
    });

    it('pages through the results without overlap', async () => {
      for (const name of ['a', 'b', 'c']) {
        await createTestUser(testApp.prisma, { email: `${name}@example.test` });
      }

      const first = (await admin.get('/api/v1/users?page=1&pageSize=2')).body as ListBody;
      const third = (await admin.get('/api/v1/users?page=3&pageSize=2')).body as ListBody;
      const beyond = (await admin.get('/api/v1/users?page=9&pageSize=2')).body as ListBody;

      expect(first).toMatchObject({ totalItems: 5, totalPages: 3 });
      expect(first.items.map((user) => user.email)).toEqual(['a@example.test', ADMIN_EMAIL]);
      expect(third.items.map((user) => user.email)).toEqual(['seed-admin@example.test']);
      expect(beyond.items).toEqual([]);
    });

    it('filters by search text, status and role, and sorts', async () => {
      await createTestUser(testApp.prisma, { email: 'zoe@example.test', isActive: false });
      const kim = await createTestUser(testApp.prisma, {
        email: 'kim@example.test',
        roleCodes: ['it_support'],
      });
      await testApp.prisma.employee.create({
        data: { userId: kim.id, employeeCode: 'E-9', fullName: 'Kim Synthetic', email: kim.email },
      });
      const emails = async (query: string): Promise<string[]> =>
        ((await admin.get(`/api/v1/users?${query}`)).body as ListBody).items.map(
          (user) => user.email,
        );

      expect(await emails('search=ZOE')).toEqual(['zoe@example.test']);
      expect(await emails('search=synthetic')).toEqual(['kim@example.test']);
      expect(await emails('isActive=false')).toEqual(['zoe@example.test']);
      expect(await emails('roleCode=it_support')).toEqual(['kim@example.test']);
      expect(await emails('roleCode=super_admin&sortBy=email&sortDirection=desc')).toEqual([
        'seed-admin@example.test',
        ADMIN_EMAIL,
      ]);
      // Only the admin has signed in, so they sort first and the rest keep a stable order.
      expect((await emails('sortBy=lastLoginAt&sortDirection=desc'))[0]).toBe(ADMIN_EMAIL);
      expect(await emails('sortBy=createdAt&sortDirection=desc&pageSize=1')).toEqual([
        'kim@example.test',
      ]);
    });

    it('treats SQL-like search text as plain text', async () => {
      const response = await admin.get(
        `/api/v1/users?search=${encodeURIComponent("' OR 1=1; DROP TABLE users; --")}`,
      );

      expect(response.status).toBe(200);
      expect((response.body as ListBody).items).toEqual([]);
      expect(await testApp.prisma.user.count()).toBe(2);
    });

    it.each([
      'page=0',
      'page=abc',
      'pageSize=0',
      'pageSize=101',
      'pageSize=1.5',
      'isActive=yes',
      'roleCode=Admin%27--',
      'sortBy=passwordHash',
      'sortDirection=sideways',
      `search=${'x'.repeat(101)}`,
      'unknown=1',
    ])('rejects the query %s', async (query) => {
      const response = await admin.get(`/api/v1/users?${query}`);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('accepts the largest page size', async () => {
      expect((await admin.get('/api/v1/users?pageSize=100')).status).toBe(200);
    });
  });

  describe('GET /users/:userId', () => {
    it('returns one user and reports a lock', async () => {
      const target = await createTarget();
      await testApp.prisma.user.update({
        where: { id: target.id },
        data: { lockedUntil: new Date(Date.now() + 60_000) },
      });

      const response = await admin.get(`/api/v1/users/${target.id}`);

      expect(response.body).toMatchObject({
        id: target.id,
        email: 'target@example.test',
        isActive: true,
        isLocked: true,
        lastLoginAt: null,
        roles: [{ code: 'employee', name: 'Employee' }],
        employee: null,
      });
    });

    it('returns 404 for an unknown id and 400 for a malformed one', async () => {
      expect((await admin.get(`/api/v1/users/${randomUUID()}`)).status).toBe(404);
      const malformed = await admin.get('/api/v1/users/1%20OR%201=1');
      expect(malformed.status).toBe(400);
      expect(malformed.body).toMatchObject({ code: 'BAD_REQUEST' });
    });
  });

  describe('POST /users', () => {
    const valid = {
      email: 'New.Person@Example.Test',
      temporaryPassword: TEMP_PASSWORD,
      roleCodes: ['asset_manager', 'it_support'],
    };

    it('creates a user who must change the temporary password within 72 hours', async () => {
      const response = await admin.post('/api/v1/users').send(valid);

      expect(response.status).toBe(201);
      const body = response.body as UserBody;
      expect(body).toMatchObject({
        email: 'new.person@example.test',
        isActive: true,
        mustChangePassword: true,
        roles: [{ code: 'asset_manager' }, { code: 'it_support' }],
      });
      expect(response.text).not.toContain(TEMP_PASSWORD);
      const stored = await testApp.prisma.user.findUniqueOrThrow({ where: { id: body.id } });
      expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
      const hours = ((stored.temporaryPasswordExpiresAt?.getTime() ?? 0) - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(71.9);
      expect(hours).toBeLessThanOrEqual(72);
      const roles = await testApp.prisma.userRole.findMany({ where: { userId: body.id } });
      expect(roles.every((role) => role.assignedById === adminId)).toBe(true);

      const newUser = await signIn(testApp.server, 'new.person@example.test', TEMP_PASSWORD);
      expect((await newUser.get('/api/v1/profile')).status).toBe(403);
      expect((await newUser.get('/api/v1/auth/me')).status).toBe(200);
    });

    it('records the creation without the password', async () => {
      const response = await admin.post('/api/v1/users').send(valid);

      const rows = await testApp.prisma.auditLog.findMany({ where: { action: 'user.create' } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId: adminId,
        entityType: 'user',
        entityId: (response.body as UserBody).id,
        outcome: 'SUCCESS',
        metadata: { roleCodes: ['asset_manager', 'it_support'] },
      });
      expect(JSON.stringify(rows)).not.toContain(TEMP_PASSWORD);
    });

    it('refuses an email that is already used, whatever its case', async () => {
      const response = await admin
        .post('/api/v1/users')
        .send({ ...valid, email: 'ADMIN@example.test' });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'EMAIL_TAKEN' });
      expect(await countAudit('user.create')).toBe(0);
    });

    it('refuses a weak temporary password and an unknown role', async () => {
      const weak = await admin.post('/api/v1/users').send({ ...valid, temporaryPassword: 'short' });
      const unknown = await admin.post('/api/v1/users').send({ ...valid, roleCodes: ['wizard'] });

      expect(weak.status).toBe(400);
      expect(weak.body).toMatchObject({ code: 'WEAK_PASSWORD' });
      expect(unknown.status).toBe(400);
      expect(unknown.body).toMatchObject({ code: 'UNKNOWN_ROLE' });
      expect(await testApp.prisma.user.count()).toBe(2);
    });

    it.each([
      ['no roles', { ...valid, roleCodes: [] }],
      ['duplicate roles', { ...valid, roleCodes: ['employee', 'employee'] }],
      ['roles that are not text', { ...valid, roleCodes: [{ code: 'employee' }] }],
      [
        'too many roles',
        { ...valid, roleCodes: Array.from({ length: 11 }, (_, i) => `r_${'a'.repeat(i + 1)}`) },
      ],
      ['a malformed email', { ...valid, email: 'nope' }],
      ['an over-long password', { ...valid, temporaryPassword: 'x'.repeat(129) }],
      ['an attempt to set isActive', { ...valid, isActive: false }],
      ['an attempt to set the hash', { ...valid, passwordHash: 'x' }],
      ['an attempt to skip the forced change', { ...valid, mustChangePassword: false }],
    ])('rejects %s', async (_label, body) => {
      const response = await admin.post('/api/v1/users').send(body);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await testApp.prisma.user.count()).toBe(2);
    });
  });

  describe('PATCH /users/:userId', () => {
    it('changes the email and records it', async () => {
      const target = await createTarget();

      const response = await admin
        .patch(`/api/v1/users/${target.id}`)
        .send({ email: 'Renamed@example.test', expectedUpdatedAt: target.updatedAt });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ id: target.id, email: 'renamed@example.test' });
      expect((response.body as UserBody).updatedAt).not.toBe(target.updatedAt);
      expect(await countAudit('user.update')).toBe(1);
    });

    it('refuses an edit made from an out-of-date copy', async () => {
      const target = await createTarget();
      const body = { email: 'first@example.test', expectedUpdatedAt: target.updatedAt };
      await admin.patch(`/api/v1/users/${target.id}`).send(body);

      const stale = await admin
        .patch(`/api/v1/users/${target.id}`)
        .send({ ...body, email: 'second@example.test' });

      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });
      const stored = await testApp.prisma.user.findUniqueOrThrow({ where: { id: target.id } });
      expect(stored.email).toBe('first@example.test');
    });

    // CC-02: the version check and the write used to be separate, so simultaneous edits both won.
    it('keeps exactly one of several simultaneous edits of the same version', async () => {
      const target = await createTarget();

      const responses = await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          admin.patch(`/api/v1/users/${target.id}`).send({
            email: `racer${String(index)}@example.test`,
            expectedUpdatedAt: target.updatedAt,
          }),
        ),
      );

      const winners = responses.filter((response) => response.status === 200);
      const losers = responses.filter((response) => response.status !== 200);
      expect(winners.map((response) => response.status)).toEqual([200]);
      expect(
        losers.map((response) => [response.status, (response.body as { code: string }).code]),
      ).toEqual(losers.map(() => [409, 'STALE_UPDATE']));
      const stored = await testApp.prisma.user.findUniqueOrThrow({ where: { id: target.id } });
      expect(stored.email).toBe((winners[0]?.body as UserBody | undefined)?.email);
      expect(await countAudit('user.update')).toBe(1);
    });

    it('refuses an email that belongs to someone else but allows keeping your own', async () => {
      const target = await createTarget();

      const taken = await admin
        .patch(`/api/v1/users/${target.id}`)
        .send({ email: ADMIN_EMAIL, expectedUpdatedAt: target.updatedAt });
      const same = await admin
        .patch(`/api/v1/users/${target.id}`)
        .send({ email: target.email, expectedUpdatedAt: target.updatedAt });

      expect(taken.status).toBe(409);
      expect(taken.body).toMatchObject({ code: 'EMAIL_TAKEN' });
      expect(same.status).toBe(200);
    });

    it('returns 404 for an unknown user and rejects extra or missing fields', async () => {
      const target = await createTarget();
      const valid = { email: 'x@example.test', expectedUpdatedAt: target.updatedAt };

      expect((await admin.patch(`/api/v1/users/${randomUUID()}`).send(valid)).status).toBe(404);
      for (const body of [
        { ...valid, isActive: false },
        { ...valid, roleCodes: ['super_admin'] },
        { email: valid.email },
        { ...valid, expectedUpdatedAt: 'yesterday' },
      ]) {
        const response = await admin.patch(`/api/v1/users/${target.id}`).send(body);
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      }
    });
  });

  describe('PATCH /users/:userId/status', () => {
    it('deactivates a user and ends their session on the next request', async () => {
      const target = await createTarget();
      const targetAgent = await signIn(testApp.server, target.email);
      expect((await targetAgent.get('/api/v1/profile')).status).toBe(200);

      const response = await admin
        .patch(`/api/v1/users/${target.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: target.updatedAt });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ isActive: false });
      expect((await targetAgent.get('/api/v1/profile')).status).toBe(401);
      expect((await targetAgent.post('/api/v1/auth/refresh')).status).toBe(401);
      const login = await request(testApp.server)
        .post('/api/v1/auth/login')
        .send({ email: target.email, password: TEST_PASSWORD });
      expect(login.status).toBe(401);
      expect(await countAudit('user.deactivate')).toBe(1);
    });

    it('reactivates a user and clears any lock', async () => {
      const created = await createTestUser(testApp.prisma, {
        email: 'target@example.test',
        isActive: false,
      });
      await testApp.prisma.user.update({
        where: { id: created.id },
        data: { failedLoginCount: 3, lockedUntil: new Date(Date.now() + 60_000) },
      });
      const target = (await admin.get(`/api/v1/users/${created.id}`)).body as UserBody;

      const response = await admin
        .patch(`/api/v1/users/${target.id}/status`)
        .send({ isActive: true, expectedUpdatedAt: target.updatedAt });

      expect(response.body).toMatchObject({ isActive: true, isLocked: false });
      expect(await countAudit('user.activate')).toBe(1);
      const reactivated = await signIn(testApp.server, target.email);
      expect((await reactivated.get('/api/v1/profile')).status).toBe(200);
    });

    it('does nothing and records nothing when the status is already as asked', async () => {
      const target = await createTarget();

      const response = await admin
        .patch(`/api/v1/users/${target.id}/status`)
        .send({ isActive: true, expectedUpdatedAt: target.updatedAt });

      expect(response.status).toBe(200);
      expect((response.body as UserBody).updatedAt).toBe(target.updatedAt);
      expect(await countAudit('user.activate')).toBe(0);
    });

    it('refuses to let a user deactivate themself', async () => {
      const self = (await admin.get(`/api/v1/users/${adminId}`)).body as UserBody;

      const response = await admin
        .patch(`/api/v1/users/${adminId}/status`)
        .send({ isActive: false, expectedUpdatedAt: self.updatedAt });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'CANNOT_CHANGE_OWN_STATUS' });
    });

    it('refuses to deactivate the last active Super Admin', async () => {
      // Through the API the caller is always a second active Super Admin, so the rule only
      // bites in a race: the caller passed the guard and was deactivated a moment later.
      const other = await createTarget('other-admin@example.test', ['super_admin']);
      await testApp.prisma.user.updateMany({
        where: { id: { not: other.id } },
        data: { isActive: false },
      });

      const attempt = testApp.app
        .get(SetUserStatusUseCase)
        .execute(
          superAdminContext(adminId),
          other.id,
          { isActive: false, expectedUpdatedAt: other.updatedAt },
          NO_ORIGIN,
        );

      await expect(attempt).rejects.toMatchObject({ code: 'LAST_SUPER_ADMIN' });
      const stored = await testApp.prisma.user.findUniqueOrThrow({ where: { id: other.id } });
      expect(stored.isActive).toBe(true);
    });

    it('lets one Super Admin deactivate another while one remains', async () => {
      const other = await createTarget('other-admin@example.test', ['super_admin']);

      const response = await admin
        .patch(`/api/v1/users/${other.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: other.updatedAt });

      expect(response.status).toBe(200);
    });

    it('keeps at least one Super Admin when two deactivate each other at once', async () => {
      await testApp.prisma.user.updateMany({
        where: { email: 'seed-admin@example.test' },
        data: { isActive: false },
      });
      const other = await createTarget('other-admin@example.test', ['super_admin']);
      const otherAgent = await signIn(testApp.server, other.email);
      const self = (await admin.get(`/api/v1/users/${adminId}`)).body as UserBody;

      const responses = await Promise.all([
        admin
          .patch(`/api/v1/users/${other.id}/status`)
          .send({ isActive: false, expectedUpdatedAt: other.updatedAt }),
        otherAgent
          .patch(`/api/v1/users/${adminId}/status`)
          .send({ isActive: false, expectedUpdatedAt: self.updatedAt }),
      ]);

      const statuses = responses.map((response) => response.status);
      expect(statuses.filter((status) => status === 200).length).toBeLessThanOrEqual(1);
      for (const status of statuses) {
        expect([200, 401, 409]).toContain(status);
      }
      const activeSuperAdmins = await testApp.prisma.user.count({
        where: { isActive: true, userRoles: { some: { role: { code: 'super_admin' } } } },
      });
      expect(activeSuperAdmins).toBeGreaterThanOrEqual(1);
    });

    it('rejects a stale copy, an unknown user and a non-boolean status', async () => {
      const target = await createTarget();
      const path = `/api/v1/users/${target.id}/status`;

      const stale = await admin
        .patch(path)
        .send({ isActive: false, expectedUpdatedAt: '2020-01-01T00:00:00.000Z' });
      const unknown = await admin
        .patch(`/api/v1/users/${randomUUID()}/status`)
        .send({ isActive: false, expectedUpdatedAt: target.updatedAt });
      const invalid = await admin
        .patch(path)
        .send({ isActive: 'false', expectedUpdatedAt: target.updatedAt });

      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect(unknown.status).toBe(404);
      expect(invalid.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  describe('PUT /users/:userId/roles', () => {
    it('replaces the roles, ends the sessions and records what changed', async () => {
      const target = await createTarget('target@example.test', ['employee', 'it_support']);
      const targetAgent = await signIn(testApp.server, target.email);

      const response = await admin
        .put(`/api/v1/users/${target.id}/roles`)
        .send({ roleCodes: ['it_support', 'asset_manager'], expectedUpdatedAt: target.updatedAt });

      expect(response.status).toBe(200);
      expect((response.body as UserBody).roles.map((role) => role.code)).toEqual([
        'asset_manager',
        'it_support',
      ]);
      expect((await targetAgent.get('/api/v1/profile')).status).toBe(401);
      const rows = await testApp.prisma.auditLog.findMany({
        where: { action: 'user.roles_change' },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId: adminId,
        entityId: target.id,
        metadata: { added: ['asset_manager'], removed: ['employee'] },
      });
      // The new permissions apply as soon as the user signs in again.
      const again = await signIn(testApp.server, target.email);
      expect((await again.get('/api/v1/users')).status).toBe(200);
    });

    it('does nothing when the roles are already as asked', async () => {
      const target = await createTarget();
      const targetAgent = await signIn(testApp.server, target.email);

      const response = await admin
        .put(`/api/v1/users/${target.id}/roles`)
        .send({ roleCodes: ['employee'], expectedUpdatedAt: target.updatedAt });

      expect(response.status).toBe(200);
      expect(await countAudit('user.roles_change')).toBe(0);
      expect((await targetAgent.get('/api/v1/profile')).status).toBe(200);
    });

    it('refuses to let a user change their own roles', async () => {
      const self = (await admin.get(`/api/v1/users/${adminId}`)).body as UserBody;

      const response = await admin
        .put(`/api/v1/users/${adminId}/roles`)
        .send({ roleCodes: ['employee'], expectedUpdatedAt: self.updatedAt });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'CANNOT_CHANGE_OWN_ROLES' });
    });

    it('refuses to take the role from the last active Super Admin', async () => {
      const other = await createTarget('other-admin@example.test', ['super_admin']);
      await testApp.prisma.user.updateMany({
        where: { id: { not: other.id } },
        data: { isActive: false },
      });

      const attempt = testApp.app
        .get(SetUserRolesUseCase)
        .execute(
          superAdminContext(adminId),
          other.id,
          { roleCodes: ['employee'], expectedUpdatedAt: other.updatedAt },
          NO_ORIGIN,
        );

      await expect(attempt).rejects.toMatchObject({ code: 'LAST_SUPER_ADMIN' });
      expect(await testApp.prisma.userRole.count({ where: { userId: other.id } })).toBe(1);
    });

    it('lets one Super Admin demote another while one remains', async () => {
      const other = await createTarget('other-admin@example.test', ['super_admin']);

      const response = await admin
        .put(`/api/v1/users/${other.id}/roles`)
        .send({ roleCodes: ['employee'], expectedUpdatedAt: other.updatedAt });

      expect(response.status).toBe(200);
      expect((response.body as UserBody).roles.map((role) => role.code)).toEqual(['employee']);
    });

    it('lets an inactive Super Admin be demoted even when they are the only other one', async () => {
      const created = await createTestUser(testApp.prisma, {
        email: 'old-admin@example.test',
        roleCodes: ['super_admin'],
        isActive: false,
      });
      const target = (await admin.get(`/api/v1/users/${created.id}`)).body as UserBody;

      const response = await admin
        .put(`/api/v1/users/${target.id}/roles`)
        .send({ roleCodes: ['employee'], expectedUpdatedAt: target.updatedAt });

      expect(response.status).toBe(200);
    });

    it('rejects unknown roles, a stale copy and an unknown user', async () => {
      const target = await createTarget();
      const path = `/api/v1/users/${target.id}/roles`;

      const unknownRole = await admin
        .put(path)
        .send({ roleCodes: ['wizard'], expectedUpdatedAt: target.updatedAt });
      const stale = await admin
        .put(path)
        .send({ roleCodes: ['it_support'], expectedUpdatedAt: '2020-01-01T00:00:00.000Z' });
      const unknownUser = await admin
        .put(`/api/v1/users/${randomUUID()}/roles`)
        .send({ roleCodes: ['it_support'], expectedUpdatedAt: target.updatedAt });
      const empty = await admin
        .put(path)
        .send({ roleCodes: [], expectedUpdatedAt: target.updatedAt });

      expect(unknownRole.body).toMatchObject({ code: 'UNKNOWN_ROLE' });
      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect(unknownUser.status).toBe(404);
      expect(empty.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  describe('a user manager who is not a Super Admin', () => {
    let manager: TestAgent;

    beforeEach(async () => {
      const permissions = await testApp.prisma.permission.findMany({
        where: { code: { in: ['admin.users.manage', 'admin.roles.assign', 'users.read'] } },
      });
      await testApp.prisma.role.create({
        data: {
          code: 'user_manager',
          name: 'User Manager',
          rolePermissions: {
            create: permissions.map((permission) => ({ permissionId: permission.id })),
          },
        },
      });
      await createTestUser(testApp.prisma, {
        email: 'manager@example.test',
        roleCodes: ['user_manager'],
      });
      manager = await signIn(testApp.server, 'manager@example.test');
    });

    it('can manage an ordinary user', async () => {
      const target = await createTarget();

      const response = await manager
        .post(`/api/v1/users/${target.id}/reset-password`)
        .send({ temporaryPassword: TEMP_PASSWORD });

      expect(response.status).toBe(200);
    });

    it('cannot change, deactivate, demote or reset a Super Admin', async () => {
      const self = (await admin.get(`/api/v1/users/${adminId}`)).body as UserBody;
      const base = `/api/v1/users/${adminId}`;
      const expectedUpdatedAt = self.updatedAt;

      const responses = [
        await manager.patch(base).send({ email: 'taken@example.test', expectedUpdatedAt }),
        await manager.patch(`${base}/status`).send({ isActive: false, expectedUpdatedAt }),
        await manager.put(`${base}/roles`).send({ roleCodes: ['employee'], expectedUpdatedAt }),
        await manager.post(`${base}/reset-password`).send({ temporaryPassword: TEMP_PASSWORD }),
      ];

      for (const response of responses) {
        expect(response.status).toBe(403);
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      }
      expect((await admin.get('/api/v1/profile')).status).toBe(200);
    });

    it('cannot make anyone a Super Admin, by creation or by role change', async () => {
      const target = await createTarget();

      const created = await manager.post('/api/v1/users').send({
        email: 'escalation@example.test',
        temporaryPassword: TEMP_PASSWORD,
        roleCodes: ['super_admin'],
      });
      const promoted = await manager
        .put(`/api/v1/users/${target.id}/roles`)
        .send({ roleCodes: ['super_admin'], expectedUpdatedAt: target.updatedAt });

      expect(created.status).toBe(403);
      expect(promoted.status).toBe(403);
      expect(await testApp.prisma.user.count({ where: { email: 'escalation@example.test' } })).toBe(
        0,
      );
    });

    it('cannot create users at all without the role permission', async () => {
      const assign = await testApp.prisma.permission.findUniqueOrThrow({
        where: { code: 'admin.roles.assign' },
      });
      await testApp.prisma.rolePermission.deleteMany({
        where: { permissionId: assign.id, role: { code: 'user_manager' } },
      });

      const response = await manager.post('/api/v1/users').send({
        email: 'new@example.test',
        temporaryPassword: TEMP_PASSWORD,
        roleCodes: ['employee'],
      });

      expect(response.status).toBe(403);
    });
  });

  describe('POST /users/:userId/reset-password', () => {
    it('sets a temporary password, ends sessions, clears the lock and forces a change', async () => {
      const target = await createTarget();
      const targetAgent = await signIn(testApp.server, target.email);
      await testApp.prisma.user.update({
        where: { id: target.id },
        data: { failedLoginCount: 4, lockedUntil: new Date(Date.now() + 60_000) },
      });

      const response = await admin
        .post(`/api/v1/users/${target.id}/reset-password`)
        .send({ temporaryPassword: TEMP_PASSWORD });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ mustChangePassword: true, isLocked: false });
      expect(response.text).not.toContain(TEMP_PASSWORD);
      expect((await targetAgent.get('/api/v1/profile')).status).toBe(401);
      const oldLogin = await request(testApp.server)
        .post('/api/v1/auth/login')
        .send({ email: target.email, password: TEST_PASSWORD });
      expect(oldLogin.status).toBe(401);
      const fresh = await signIn(testApp.server, target.email, TEMP_PASSWORD);
      expect((await fresh.get('/api/v1/profile')).status).toBe(403);
      const rows = await testApp.prisma.auditLog.findMany({
        where: { action: 'user.credential_reset' },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ actorId: adminId, entityId: target.id });
      expect(JSON.stringify(rows)).not.toContain(TEMP_PASSWORD);
    });

    it('refuses your own account, a weak password, an unknown user and extra fields', async () => {
      const target = await createTarget();

      const own = await admin
        .post(`/api/v1/users/${adminId}/reset-password`)
        .send({ temporaryPassword: TEMP_PASSWORD });
      const weak = await admin
        .post(`/api/v1/users/${target.id}/reset-password`)
        .send({ temporaryPassword: 'target-target-1' });
      const unknown = await admin
        .post(`/api/v1/users/${randomUUID()}/reset-password`)
        .send({ temporaryPassword: TEMP_PASSWORD });
      const extra = await admin
        .post(`/api/v1/users/${target.id}/reset-password`)
        .send({ temporaryPassword: TEMP_PASSWORD, mustChangePassword: false });

      expect(own.status).toBe(409);
      expect(own.body).toMatchObject({ code: 'USE_CHANGE_PASSWORD' });
      expect(weak.body).toMatchObject({ code: 'WEAK_PASSWORD' });
      expect(unknown.status).toBe(404);
      expect(extra.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await countAudit('user.credential_reset')).toBe(0);
    });
  });

  describe('GET /roles', () => {
    it('lists every role with its permissions', async () => {
      const response = await admin.get('/api/v1/roles');

      expect(response.status).toBe(200);
      const roles = response.body as {
        code: string;
        name: string;
        isSystem: boolean;
        permissions: { code: string; description: string }[];
      }[];
      expect(roles.map((role) => role.name)).toEqual([
        'Asset Manager',
        'Department Manager',
        'Employee',
        'IT Support',
        'Super Admin',
      ]);
      const assetManager = roles.find((role) => role.code === 'asset_manager');
      expect(assetManager?.permissions.map((permission) => permission.code)).toEqual([
        'assets.export',
        'assets.manage',
        'assets.read',
        'assets.read.own',
        'assets.retire',
        'assignments.acknowledge',
        'assignments.manage',
        'assignments.read',
        'categories.read',
        'departments.read',
        'depreciation.manage',
        'depreciation.read',
        'employees.read',
        'licenses.manage',
        'licenses.read',
        'locations.read',
        'maintenance.manage',
        'maintenance.read',
        'maintenance.request',
        'notifications.read',
        'reports.read',
        'returns.acknowledge',
        'returns.manage',
        'settings.read',
        'transfers.manage',
        'transfers.read',
        'users.read',
        'warranty.manage',
      ]);
      expect(assetManager?.permissions[0]?.description).toBe(
        'Export the asset register as a CSV file',
      );
    });
  });

  describe('profile', () => {
    async function createEmployeeUser(): Promise<{ agent: TestAgent; userId: string }> {
      const user = await createTestUser(testApp.prisma, { email: 'staff@example.test' });
      await testApp.prisma.employee.create({
        data: {
          userId: user.id,
          employeeCode: 'E-100',
          fullName: 'Synthetic Staff',
          email: user.email,
          designation: 'Analyst',
        },
      });
      return { agent: await signIn(testApp.server, user.email), userId: user.id };
    }

    it('returns the caller, never anyone else', async () => {
      const { agent, userId } = await createEmployeeUser();

      const response = await agent.get('/api/v1/profile');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: userId,
        email: 'staff@example.test',
        employee: {
          employeeCode: 'E-100',
          fullName: 'Synthetic Staff',
          designation: 'Analyst',
          contactNumber: null,
          departmentId: null,
        },
      });
      expect((await agent.get(`/api/v1/profile/${adminId}`)).status).toBe(404);
      expect((await agent.get(`/api/v1/profile?userId=${adminId}`)).body).toMatchObject({
        id: userId,
      });
    });

    it('updates and clears the caller’s own contact number', async () => {
      const { agent, userId } = await createEmployeeUser();

      const updated = await agent
        .patch('/api/v1/profile')
        .send({ contactNumber: '+91 98765 43210' });
      const cleared = await agent.patch('/api/v1/profile').send({ contactNumber: null });

      expect(updated.status).toBe(200);
      expect((updated.body as UserBody).employee?.contactNumber).toBe('+91 98765 43210');
      expect((cleared.body as UserBody).employee?.contactNumber).toBeNull();
      const rows = await testApp.prisma.auditLog.findMany({ where: { action: 'profile.update' } });
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ actorId: userId, entityType: 'employee' });
    });

    it.each([
      ['letters', { contactNumber: 'call me' }],
      ['markup', { contactNumber: '<script>1</script>' }],
      ['a missing value', {}],
      [
        'an attempt to change the email',
        { contactNumber: '+91 98765 43210', email: 'x@example.test' },
      ],
      [
        'an attempt to pick another user',
        { contactNumber: '+91 98765 43210', userId: randomUUID() },
      ],
    ])('rejects %s', async (_label, body) => {
      const { agent } = await createEmployeeUser();

      const response = await agent.patch('/api/v1/profile').send(body);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('explains when the account has no employee record', async () => {
      const response = await admin
        .patch('/api/v1/profile')
        .send({ contactNumber: '+91 98765 43210' });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'NO_EMPLOYEE_RECORD' });
    });
  });
});
