import { Logger } from '@nestjs/common';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import {
  createTestApp,
  createTestUser,
  resetDatabase,
  signIn,
  WEB_ORIGIN,
} from './support/test-app';
import type { TestApp } from './support/test-app';

const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];
const ADMIN_EMAIL = 'admin@example.test';
const PATH = '/api/v1/settings';

interface Settings {
  name: string;
  currency: string;
  timeZone: string;
  assetTagPrefix: string;
  allocationApprovalEnabled: boolean;
  warrantyReminderDays: number[];
  updatedAt: string;
}

const SETTINGS_KEYS = [
  'allocationApprovalEnabled',
  'assetTagPrefix',
  'currency',
  'name',
  'timeZone',
  'updatedAt',
  'warrantyReminderDays',
];

function keysOf(value: unknown): string[] {
  return typeof value === 'object' && value !== null ? Object.keys(value).sort() : [];
}

/** Checks the exact response shape and the type of every field, then returns it typed. */
function readSettings(body: unknown): Settings {
  const settings: Settings = Object.assign(
    {
      name: '',
      currency: '',
      timeZone: '',
      assetTagPrefix: '',
      allocationApprovalEnabled: false,
      warrantyReminderDays: [],
      updatedAt: '',
    },
    body,
  );
  expect(keysOf(body)).toEqual(SETTINGS_KEYS);
  for (const key of ['name', 'currency', 'timeZone', 'assetTagPrefix', 'updatedAt'] as const) {
    expect(typeof settings[key]).toBe('string');
  }
  expect(typeof settings.allocationApprovalEnabled).toBe('boolean');
  expect(Array.isArray(settings.warrantyReminderDays)).toBe(true);
  expect(settings.warrantyReminderDays.every((day) => Number.isInteger(day))).toBe(true);
  return settings;
}

describe('organization settings endpoints', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let adminId: string;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    adminId = (
      await createTestUser(testApp.prisma, { email: ADMIN_EMAIL, roleCodes: ['super_admin'] })
    ).id;
    admin = await signIn(testApp.server, ADMIN_EMAIL);
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  async function current(): Promise<Settings> {
    const response = await admin.get(PATH);
    expect(response.status).toBe(200);
    return readSettings(response.body);
  }

  /** Every editable field, taken from a copy the caller has read, with changes applied. */
  function body(from: Settings, changes: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      name: from.name,
      currency: from.currency,
      timeZone: from.timeZone,
      assetTagPrefix: from.assetTagPrefix,
      allocationApprovalEnabled: from.allocationApprovalEnabled,
      warrantyReminderDays: from.warrantyReminderDays,
      expectedUpdatedAt: from.updatedAt,
      ...changes,
    };
  }

  function auditRows() {
    return testApp.prisma.auditLog.findMany({ where: { action: 'settings.update' } });
  }

  describe('GET /settings', () => {
    it('returns the default settings and nothing internal', async () => {
      const response = await admin.get(PATH);

      expect(response.status).toBe(200);
      expect(readSettings(response.body)).toMatchObject({
        name: 'My Organization',
        currency: 'USD',
        timeZone: 'UTC',
        assetTagPrefix: 'AST',
        allocationApprovalEnabled: false,
        warrantyReminderDays: [90, 60, 30, 0],
      });
      expect(response.body).not.toHaveProperty('id');
      expect(response.body).not.toHaveProperty('createdAt');
    });
  });

  describe('PATCH /settings', () => {
    it('stores every field and advances updatedAt', async () => {
      const before = await current();

      const response = await admin.patch(PATH).send(
        body(before, {
          name: 'Synthetic Co',
          currency: 'INR',
          timeZone: 'Asia/Kolkata',
          assetTagPrefix: 'SC',
          allocationApprovalEnabled: true,
          warrantyReminderDays: [30, 90, 0],
        }),
      );

      expect(response.status).toBe(200);
      const after = readSettings(response.body);
      expect(after).toMatchObject({
        name: 'Synthetic Co',
        currency: 'INR',
        timeZone: 'Asia/Kolkata',
        assetTagPrefix: 'SC',
        allocationApprovalEnabled: true,
        warrantyReminderDays: [90, 30, 0],
      });
      expect(new Date(after.updatedAt).getTime()).toBeGreaterThan(
        new Date(before.updatedAt).getTime(),
      );
    });

    it('shows a change to every role', async () => {
      await admin.patch(PATH).send(body(await current(), { assetTagPrefix: 'IT' }));
      await createTestUser(testApp.prisma, {
        email: 'staff@example.test',
        roleCodes: ['employee'],
      });
      const staff = await signIn(testApp.server, 'staff@example.test');

      const response = await staff.get(PATH);

      expect(response.status).toBe(200);
      expect(readSettings(response.body).assetTagPrefix).toBe('IT');
    });

    it('writes one audit row naming only the changed fields', async () => {
      const response = await admin
        .patch(PATH)
        .send(body(await current(), { currency: 'EUR', allocationApprovalEnabled: true }));

      expect(response.status).toBe(200);
      const rows = await auditRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId: adminId,
        entityType: 'organization_settings',
        entityId: '1',
        outcome: 'SUCCESS',
        metadata: { changedFields: ['currency', 'allocationApprovalEnabled'] },
      });
      expect(rows[0]?.traceId).toEqual(expect.any(String));
      expect(JSON.stringify(rows[0]?.metadata)).not.toContain('EUR');
    });

    it('changes nothing and audits nothing when the values are the same', async () => {
      const before = await current();

      const response = await admin
        .patch(PATH)
        .send(body(before, { warrantyReminderDays: [0, 30, 60, 90] }));

      expect(response.status).toBe(200);
      expect(readSettings(response.body).updatedAt).toBe(before.updatedAt);
      expect(await auditRows()).toHaveLength(0);
    });

    it('refuses a stale copy and changes nothing', async () => {
      const before = await current();
      await admin.patch(PATH).send(body(before, { name: 'First change' }));

      const response = await admin.patch(PATH).send(body(before, { name: 'Second change' }));

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect((await current()).name).toBe('First change');
      expect(await auditRows()).toHaveLength(1);
    });

    it('lets only one of two simultaneous edits from the same copy succeed', async () => {
      const before = await current();
      const second = await signIn(testApp.server, ADMIN_EMAIL);

      const responses = await Promise.all([
        admin.patch(PATH).send(body(before, { name: 'Edit A' })),
        second.patch(PATH).send(body(before, { name: 'Edit B' })),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      expect(await auditRows()).toHaveLength(1);
    });

    it('stores a trimmed name', async () => {
      const response = await admin
        .patch(PATH)
        .send(body(await current(), { name: '  Synthetic Co  ' }));

      expect(response.status).toBe(200);
      expect(readSettings(response.body).name).toBe('Synthetic Co');
    });

    it('accepts a 200-character name and refuses 201 characters', async () => {
      const before = await current();
      const ok = await admin.patch(PATH).send(body(before, { name: 'N'.repeat(200) }));
      const tooLong = await admin
        .patch(PATH)
        .send(body(readSettings(ok.body), { name: 'N'.repeat(201) }));

      expect(ok.status).toBe(200);
      expect(tooLong.status).toBe(400);
      expect(tooLong.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it.each([
      ['a lower-case prefix', { assetTagPrefix: 'it' }, 'VALIDATION_FAILED'],
      ['a prefix with a hyphen', { assetTagPrefix: 'A-B' }, 'VALIDATION_FAILED'],
      ['an 11-character prefix', { assetTagPrefix: 'ABCDEFGHIJK' }, 'VALIDATION_FAILED'],
      ['a blank name', { name: '   ' }, 'VALIDATION_FAILED'],
      ['a lower-case currency', { currency: 'usd' }, 'VALIDATION_FAILED'],
      ['an unknown currency', { currency: 'XYZ' }, 'INVALID_CURRENCY'],
      ['an unknown time zone', { timeZone: 'Mars/Base' }, 'INVALID_TIME_ZONE'],
      ['a path as a time zone', { timeZone: '../etc' }, 'INVALID_TIME_ZONE'],
      ['a non-boolean approval setting', { allocationApprovalEnabled: 'yes' }, 'VALIDATION_FAILED'],
      ['no reminder days', { warrantyReminderDays: [] }, 'VALIDATION_FAILED'],
      ['seven reminder days', { warrantyReminderDays: [1, 2, 3, 4, 5, 6, 7] }, 'VALIDATION_FAILED'],
      ['a negative reminder day', { warrantyReminderDays: [-1] }, 'VALIDATION_FAILED'],
      ['a reminder day over a year', { warrantyReminderDays: [366] }, 'VALIDATION_FAILED'],
      ['a fractional reminder day', { warrantyReminderDays: [1.5] }, 'VALIDATION_FAILED'],
      ['a reminder day as text', { warrantyReminderDays: ['30'] }, 'VALIDATION_FAILED'],
      ['a repeated reminder day', { warrantyReminderDays: [30, 30] }, 'INVALID_REMINDER_DAYS'],
      ['an invalid expectedUpdatedAt', { expectedUpdatedAt: 'yesterday' }, 'VALIDATION_FAILED'],
    ])('refuses %s with %s and changes nothing', async (_label, change, code) => {
      const before = await current();

      const response = await admin.patch(PATH).send(body(before, change));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code });
      expect(await current()).toEqual(before);
    });

    it.each([
      'name',
      'currency',
      'timeZone',
      'assetTagPrefix',
      'allocationApprovalEnabled',
      'warrantyReminderDays',
      'expectedUpdatedAt',
    ])('refuses a body without %s, or with it null', async (field) => {
      const full = body(await current());
      const missing = Object.fromEntries(Object.entries(full).filter(([key]) => key !== field));

      const withoutField = await admin.patch(PATH).send(missing);
      const asNull = await admin.patch(PATH).send({ ...full, [field]: null });

      expect(withoutField.status).toBe(400);
      expect(asNull.status).toBe(400);
      expect(withoutField.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  describe('security', () => {
    it.each(ROLE_CODES)('%s may read the settings', async (role) => {
      await createTestUser(testApp.prisma, { email: 'caller@example.test', roleCodes: [role] });
      const caller = await signIn(testApp.server, 'caller@example.test');

      expect((await caller.get(PATH)).status).toBe(200);
    });

    it.each(ROLE_CODES.filter((role) => role !== 'super_admin'))(
      '%s may not change the settings',
      async (role) => {
        const before = await current();
        await createTestUser(testApp.prisma, { email: 'caller@example.test', roleCodes: [role] });
        const caller = await signIn(testApp.server, 'caller@example.test');

        const response = await caller.patch(PATH).send(body(before, { assetTagPrefix: 'HACK' }));

        expect(response.status).toBe(403);
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
        expect(await current()).toEqual(before);
      },
    );

    it('logs a refused change as an authz.denied event and audits no change', async () => {
      const before = await current();
      await createTestUser(testApp.prisma, {
        email: 'caller@example.test',
        roleCodes: ['employee'],
      });
      const caller = await signIn(testApp.server, 'caller@example.test');
      const warn = jest.spyOn(Logger.prototype, 'warn');

      try {
        const response = await caller.patch(PATH).send(body(before, { name: 'Hijacked' }));

        expect(response.status).toBe(403);
        expect(warn).toHaveBeenCalledWith(
          expect.objectContaining({
            event: 'authz.denied',
            status: 403,
            method: 'PATCH',
            path: PATH,
          }),
        );
        expect(JSON.stringify(warn.mock.calls)).not.toContain('Hijacked');
      } finally {
        warn.mockRestore();
      }
      expect(await auditRows()).toHaveLength(0);
    });

    it('refuses both endpoints without a session', async () => {
      const anonymous = request(testApp.server);

      const read = await anonymous.get(PATH);
      const write = await anonymous.patch(PATH).send({});

      expect(read.status).toBe(401);
      expect(write.status).toBe(401);
      expect(read.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    });

    it('refuses a user who must change their password first', async () => {
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['super_admin'],
        mustChangePassword: true,
      });
      const pending = await signIn(testApp.server, 'pending@example.test');

      const response = await pending.get(PATH);

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
    });

    it('refuses a user deactivated after signing in', async () => {
      const { id } = await createTestUser(testApp.prisma, {
        email: 'leaver@example.test',
        roleCodes: ['super_admin'],
      });
      const leaver = await signIn(testApp.server, 'leaver@example.test');
      await testApp.prisma.user.update({ where: { id }, data: { isActive: false } });

      expect((await leaver.get(PATH)).status).toBe(401);
      expect((await leaver.patch(PATH).send(body(await current()))).status).toBe(401);
    });

    it('treats a user without an employee record like any other holder of the role', async () => {
      await createTestUser(testApp.prisma, {
        email: 'noemp@example.test',
        roleCodes: ['super_admin'],
      });
      const caller = await signIn(testApp.server, 'noemp@example.test');

      const response = await caller.patch(PATH).send(body(await current(), { name: 'Changed' }));

      expect(response.status).toBe(200);
    });

    it('refuses a change sent from another origin', async () => {
      const before = await current();

      const response = await admin
        .patch(PATH)
        .set('Origin', 'https://attacker.example')
        .send(body(before, { name: 'Forged' }));

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'ORIGIN_NOT_ALLOWED' });
      expect(await current()).toEqual(before);
    });

    it('accepts a change sent from the web origin', async () => {
      const response = await admin
        .patch(PATH)
        .set('Origin', WEB_ORIGIN)
        .send(body(await current(), { name: 'From the web app' }));

      expect(response.status).toBe(200);
    });

    it.each([
      ['id', { id: 2 }],
      ['createdAt', { createdAt: '2020-01-01T00:00:00.000Z' }],
      ['updatedAt', { updatedAt: '2020-01-01T00:00:00.000Z' }],
      ['an unknown field', { isSuperAdmin: true }],
    ])('refuses %s in the body', async (_label, extra) => {
      const before = await current();

      const response = await admin.patch(PATH).send({ ...body(before), ...extra });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await current()).toEqual(before);
    });

    it.each([
      ['markup', '<script>alert(1)</script> Co'],
      ['SQL text', "Robert'); DROP TABLE organization_settings;--"],
      ['emoji', 'Synthetic Co 🚀'],
    ])('stores a name with %s literally', async (_label, name) => {
      const response = await admin.patch(PATH).send(body(await current(), { name }));

      expect(response.status).toBe(200);
      expect((await current()).name).toBe(name);
    });

    it('answers errors with a code and trace id but no internals', async () => {
      const response = await admin.patch(PATH).send(body(await current(), { currency: 'XYZ' }));

      // A domain refusal carries no validation details, so the body is exactly these three keys.
      expect(keysOf(response.body)).toEqual(['code', 'message', 'traceId']);
      expect(response.body).toMatchObject({ code: 'INVALID_CURRENCY' });
      const errorBody: unknown = response.body;
      const { message, traceId } = Object.assign(
        { message: undefined, traceId: undefined },
        errorBody,
      );
      expect(typeof message).toBe('string');
      expect(typeof traceId).toBe('string');
      expect(JSON.stringify(response.body)).not.toMatch(/at |\.ts|SELECT|organization_settings/);
    });

    it('refuses a body over the size limit', async () => {
      const response = await admin
        .patch(PATH)
        .send(body(await current(), { name: 'N'.repeat(200 * 1024) }));

      expect(response.status).toBe(413);
    });
  });
});
