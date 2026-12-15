import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import type { AuditOutcome } from '../src/generated/prisma/enums';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const PATH = '/api/v1/audit-logs';
// Fixture rows sit in January; sign-ins during the test happen today, outside this range.
const FIXTURE = 'dateTo=2026-01-31';

interface AuditRow {
  id: string;
  createdAt: string;
  actor: { id: string; email: string } | null;
  action: string;
  entityType: string;
  entityId: string | null;
  outcome: string;
  ipAddress: string | null;
  traceId: string | null;
  metadata: unknown;
}

interface AuditPage {
  items: AuditRow[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

describe('audit log viewer', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let adminId: string;
  let managerId: string;
  const rows: Record<string, string> = {};

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  async function row(
    key: string,
    data: {
      createdAt: string;
      actorId: string | null;
      action: string;
      entityType: string;
      entityId?: string;
      outcome: AuditOutcome;
      metadata?: Record<string, string>;
      ipAddress?: string;
      traceId?: string;
    },
  ): Promise<void> {
    const created = await testApp.prisma.auditLog.create({
      data: {
        ...data,
        createdAt: new Date(data.createdAt),
        entityId: data.entityId ?? null,
        ipAddress: data.ipAddress ?? null,
        traceId: data.traceId ?? null,
      },
    });
    rows[key] = created.id;
  }

  async function list(query: string): Promise<AuditPage> {
    const response = await admin.get(`${PATH}?${query}`);
    expect(response.status).toBe(200);
    return response.body as AuditPage;
  }

  const keys = (page: AuditPage): string[] =>
    page.items.map((item) => Object.keys(rows).find((key) => rows[key] === item.id) ?? item.id);

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    adminId = (
      await createTestUser(testApp.prisma, {
        email: 'admin@example.test',
        roleCodes: ['super_admin'],
      })
    ).id;
    managerId = (
      await createTestUser(testApp.prisma, {
        email: 'am@example.test',
        roleCodes: ['asset_manager'],
      })
    ).id;
    admin = await signIn(testApp.server, 'admin@example.test');

    await row('A', {
      createdAt: '2026-01-10T10:00:00Z',
      actorId: managerId,
      action: 'asset.create',
      entityType: 'asset',
      entityId: 'A-1',
      outcome: 'SUCCESS',
      metadata: { assetTag: 'AST-1' },
      ipAddress: '10.0.0.1',
      traceId: 'trace-a',
    });
    await row('B', {
      createdAt: '2026-01-10T23:59:59Z',
      actorId: null,
      action: 'notification.expiry_job',
      entityType: 'system',
      outcome: 'SUCCESS',
    });
    await row('C', {
      createdAt: '2026-01-11T00:00:00Z',
      actorId: adminId,
      action: 'asset.status',
      entityType: 'asset',
      entityId: 'A-1',
      outcome: 'FAILURE',
    });
    await row('D', {
      createdAt: '2026-01-12T09:00:00Z',
      actorId: null,
      action: 'auth.login',
      entityType: 'user',
      outcome: 'FAILURE',
      metadata: { reason: 'invalid_credentials' },
    });
  });

  describe('reading (AUD-A01 to AUD-A06)', () => {
    it('lists the log newest first with every field (AUD-2)', async () => {
      const page = await list(FIXTURE);
      expect(keys(page)).toEqual(['D', 'C', 'B', 'A']);
      expect(page.items[3]).toEqual({
        id: rows.A,
        createdAt: '2026-01-10T10:00:00.000Z',
        actor: { id: managerId, email: 'am@example.test' },
        action: 'asset.create',
        entityType: 'asset',
        entityId: 'A-1',
        outcome: 'success',
        ipAddress: '10.0.0.1',
        traceId: 'trace-a',
        metadata: { assetTag: 'AST-1' },
      });
      expect(page.items[0]?.actor).toBeNull();
      expect(page.items[0]?.outcome).toBe('failure');
    });

    it('applies each filter, and a combination', async () => {
      expect(keys(await list(`${FIXTURE}&action=asset.`))).toEqual(['C', 'A']);
      expect(keys(await list(`${FIXTURE}&action=asset.create`))).toEqual(['A']);
      expect(keys(await list(`${FIXTURE}&entityType=system`))).toEqual(['B']);
      expect(keys(await list(`${FIXTURE}&entityId=A-1`))).toEqual(['C', 'A']);
      expect(keys(await list(`${FIXTURE}&outcome=failure`))).toEqual(['D', 'C']);
      expect(keys(await list(`${FIXTURE}&actor=AM%40EXAMPLE`))).toEqual(['A']);
      expect(keys(await list(`${FIXTURE}&action=asset.&outcome=success`))).toEqual(['A']);
    });

    it('filters by whole UTC days, the end day included', async () => {
      expect(keys(await list('dateFrom=2026-01-10&dateTo=2026-01-10'))).toEqual(['B', 'A']);
      expect(keys(await list('dateFrom=2026-01-11&dateTo=2026-01-11'))).toEqual(['C']);
      expect(keys(await list('dateFrom=2026-01-11&dateTo=2026-01-12'))).toEqual(['D', 'C']);
    });

    it('pages, with an empty page past the end and a size cap (AUD-A04, T149)', async () => {
      const second = await list(`${FIXTURE}&page=2&pageSize=2`);
      expect(keys(second)).toEqual(['B', 'A']);
      expect([second.page, second.pageSize, second.totalItems, second.totalPages]).toEqual([
        2, 2, 4, 2,
      ]);
      expect((await list(`${FIXTURE}&page=3&pageSize=2`)).items).toEqual([]);
      expect((await admin.get(`${PATH}?pageSize=101`)).status).toBe(400);
    });

    it('reads one row, and not an unknown or malformed id (AUD-A05)', async () => {
      const one = await admin.get(`${PATH}/${rows.A ?? ''}`);
      expect(one.status).toBe(200);
      expect((one.body as AuditRow).traceId).toBe('trace-a');
      expect((await admin.get(`${PATH}/${randomUUID()}`)).status).toBe(404);
      expect((await admin.get(`${PATH}/not-a-uuid`)).status).toBe(400);
    });

    it('does not audit reading the log (AUD-3)', async () => {
      const before = await testApp.prisma.auditLog.count();
      await list(FIXTURE);
      await admin.get(`${PATH}/${rows.A ?? ''}`);
      expect(await testApp.prisma.auditLog.count()).toBe(before);
    });
  });

  describe('security', () => {
    it('lets only the Super Admin read it (AUD-S01, T146)', async () => {
      for (const role of ['asset_manager', 'it_support', 'department_manager', 'employee']) {
        const email = `${role}-reader@example.test`;
        await createTestUser(testApp.prisma, { email, roleCodes: [role] });
        const agent = await signIn(testApp.server, email);
        expect([role, (await agent.get(PATH)).status]).toEqual([role, 403]);
        expect([role, (await agent.get(`${PATH}/${rows.A ?? ''}`)).status]).toEqual([role, 403]);
      }
      expect((await request(testApp.server).get(PATH)).status).toBe(401);
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['super_admin'],
        mustChangePassword: true,
      });
      const pending = await signIn(testApp.server, 'pending@example.test');
      expect((await pending.get(PATH)).status).toBe(403);
    });

    it('offers no way to change or delete a row (AUD-S02, T147)', async () => {
      const id = rows.A ?? '';
      expect((await admin.patch(`${PATH}/${id}`).send({ action: 'tampered' })).status).toBe(404);
      expect((await admin.put(`${PATH}/${id}`).send({ action: 'tampered' })).status).toBe(404);
      expect((await admin.delete(`${PATH}/${id}`)).status).toBe(404);
      const stored = await testApp.prisma.auditLog.findUnique({ where: { id } });
      expect(stored?.action).toBe('asset.create');
    });

    it('refuses malformed filters (AUD-S03, T148)', async () => {
      for (const query of [
        'dateFrom=2026-13-01',
        'dateFrom=2026-01-01T00:00:00Z',
        'action=Asset.Create',
        "action=asset'%20OR%201=1",
        'action=asset%25',
        'entityType=user%3B',
        'outcome=maybe',
        `actor=${'a'.repeat(255)}`,
        `entityId=${'a'.repeat(101)}`,
        'unknown=1',
      ]) {
        expect([query, (await admin.get(`${PATH}?${query}`)).status]).toEqual([query, 400]);
      }
      const reversed = await admin.get(`${PATH}?dateFrom=2026-02-01&dateTo=2026-01-01`);
      expect(reversed.status).toBe(400);
      expect((reversed.body as { code: string }).code).toBe('INVALID_DATE_RANGE');
    });

    it('returns nothing of the actor beyond id and email (AUD-S04, T150)', async () => {
      const page = await list('action=auth.login&outcome=success');
      const signInRow = page.items.find((item) => item.actor?.id === adminId);
      expect(signInRow).toBeDefined();
      expect(Object.keys(signInRow?.actor ?? {}).sort()).toEqual(['email', 'id']);
      const stored = await testApp.prisma.user.findUniqueOrThrow({ where: { id: adminId } });
      const body = JSON.stringify(page);
      expect(body).not.toContain(stored.passwordHash);
      expect(body).not.toMatch(/passwordHash|tokenVersion|refresh/i);
    });
  });
});
