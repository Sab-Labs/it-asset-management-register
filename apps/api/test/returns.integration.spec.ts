import { Logger } from '@nestjs/common';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { todayInTimeZone } from '../src/assignments/assignment-rules';
import { AuditService } from '../src/audit/audit.service';
import {
  createTestApp,
  createTestUser,
  resetDatabase,
  signIn,
  WEB_ORIGIN,
} from './support/test-app';
import type { TestApp } from './support/test-app';

const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];
const PATH = '/api/v1/returns';
const ASSIGNMENTS = '/api/v1/assignments';
const ASSETS = '/api/v1/assets';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

interface Return {
  id: string;
  status: string;
  assignmentId: string;
  asset: { id: string; assetTag: string; name: string };
  employee: { id: string; employeeCode: string; fullName: string };
  returnedOn: string;
  condition: string;
  missingItems: string | null;
  damageNotes: string | null;
  remarks: string | null;
  processedBy: string | null;
  processedAt: string;
  inspectionOutcome: string | null;
  inspectionCondition: string | null;
  inspectionNotes: string | null;
  inspectedBy: string | null;
  inspectedAt: string | null;
  acknowledgedAt: string | null;
}

interface ReturnList {
  items: Return[];
  totalItems: number;
}

interface Caller {
  agent: TestAgent;
  employeeId: string | undefined;
}

describe('asset return endpoints', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let manager: Caller;
  let holder: Caller;
  let itDepartment: string;
  let hrDepartment: string;
  let monitorCategory: string;
  const today = (): string => todayInTimeZone('UTC', new Date());

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    itDepartment = (await testApp.prisma.department.create({ data: { code: 'IT', name: 'IT' } }))
      .id;
    hrDepartment = (await testApp.prisma.department.create({ data: { code: 'HR', name: 'HR' } }))
      .id;
    monitorCategory = (
      await testApp.prisma.assetCategory.findUniqueOrThrow({ where: { code: 'MONITOR' } })
    ).id;
    await createTestUser(testApp.prisma, {
      email: 'admin@example.test',
      roleCodes: ['super_admin'],
    });
    admin = await signIn(testApp.server, 'admin@example.test');
    manager = await caller('am@example.test', 'asset_manager', itDepartment);
    holder = await caller('holder@example.test', 'employee', itDepartment);
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  /** A user with one role and, unless departmentId is undefined, a linked employee record. */
  async function caller(
    email: string,
    role: string,
    departmentId: string | null | undefined,
  ): Promise<Caller> {
    const user = await createTestUser(testApp.prisma, { email, roleCodes: [role] });
    let employeeId: string | undefined;
    if (departmentId !== undefined) {
      employeeId = (
        await testApp.prisma.employee.create({
          data: {
            employeeCode: `E-${email.split('@')[0] ?? 'x'}`,
            fullName: `Synthetic ${email}`,
            email,
            departmentId,
            userId: user.id,
          },
        })
      ).id;
    }
    return { agent: await signIn(testApp.server, email), employeeId };
  }

  async function asset(): Promise<string> {
    const response = await manager.agent.post(ASSETS).send({
      name: 'Synthetic laptop',
      categoryId: monitorCategory,
      condition: 'good',
      purchaseDate: '2026-01-15',
    });
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  /** An asset allocated to `who` and acknowledged by them: an active assignment. */
  async function active(who: Caller = holder): Promise<{ assetId: string; assignmentId: string }> {
    const assetId = await asset();
    // SOD-1: the Asset Manager cannot allocate to themselves, so the Super Admin does it then.
    const allocator = who === manager ? admin : manager.agent;
    const created = await allocator
      .post(ASSIGNMENTS)
      .send({ assetId, employeeId: who.employeeId, allocatedOn: today(), condition: 'good' });
    expect(created.status).toBe(201);
    const assignmentId = (created.body as { id: string }).id;
    const acknowledged = await who.agent.post(`${ASSIGNMENTS}/${assignmentId}/acknowledge`);
    expect(acknowledged.status).toBe(200);
    return { assetId, assignmentId };
  }

  function body(assignmentId: string, changes: Record<string, unknown> = {}) {
    return { assignmentId, returnedOn: today(), condition: 'fair', ...changes };
  }

  async function processReturn(assignmentId: string): Promise<Return> {
    const response = await manager.agent.post(PATH).send(body(assignmentId));
    expect(response.status).toBe(201);
    return response.body as Return;
  }

  async function assetRow(id: string): Promise<{ status: string; condition: string }> {
    return testApp.prisma.asset.findUniqueOrThrow({
      where: { id },
      select: { status: true, condition: true },
    });
  }

  async function auditCount(action: string): Promise<number> {
    return testApp.prisma.auditLog.count({ where: { action } });
  }

  describe('process a return', () => {
    it('records it, closes the assignment and awaits inspection (RET-I01, BR-19)', async () => {
      const { assetId, assignmentId } = await active();

      const response = await manager.agent.post(PATH).send(
        body(assignmentId, {
          missingItems: '  Charger  ',
          damageNotes: 'Scratched lid',
          remarks: 'Left the company',
        }),
      );

      expect(response.status).toBe(201);
      const created = response.body as Return;
      expect(created).toMatchObject({
        status: 'pending_inspection',
        assignmentId,
        asset: { id: assetId },
        employee: { id: holder.employeeId },
        returnedOn: today(),
        condition: 'fair',
        missingItems: 'Charger',
        damageNotes: 'Scratched lid',
        remarks: 'Left the company',
        processedBy: 'am@example.test',
        inspectionOutcome: null,
        acknowledgedAt: null,
      });
      expect((await assetRow(assetId)).status).toBe('PENDING_INSPECTION');
      const assignment = await testApp.prisma.assetAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
      });
      expect(assignment.status).toBe('RETURNED');
      expect(
        await testApp.prisma.assetLifecycleEvent.count({
          where: { assetId, fromStatus: 'ASSIGNED', toStatus: 'PENDING_INSPECTION' },
        }),
      ).toBe(1);
      expect(await auditCount('return.create')).toBe(1);
    });

    it('keeps the returned asset away from allocation until inspected (RET-I02, T86)', async () => {
      const { assetId } = await active();
      const other = await caller('next@example.test', 'employee', itDepartment);
      const returned = await active(other);
      await processReturn(returned.assignmentId);

      const realloc = await manager.agent.post(ASSIGNMENTS).send({
        assetId: returned.assetId,
        employeeId: holder.employeeId,
        allocatedOn: today(),
        condition: 'good',
      });

      expect(realloc.status).toBe(409);
      expect(realloc.body).toMatchObject({ code: 'ASSET_NOT_AVAILABLE' });
      expect(assetId).not.toBe(returned.assetId);
    });

    it('refuses an assignment that is not active (RET-I05, BR-18)', async () => {
      const assetId = await asset();
      const pending = (
        await manager.agent
          .post(ASSIGNMENTS)
          .send({ assetId, employeeId: holder.employeeId, allocatedOn: today(), condition: 'good' })
      ).body as { id: string };

      const early = await manager.agent.post(PATH).send(body(pending.id));
      await manager.agent.post(`${ASSIGNMENTS}/${pending.id}/cancel`).send({ reason: 'Redo' });
      const cancelled = await manager.agent.post(PATH).send(body(pending.id));
      const { assignmentId } = await active();
      await processReturn(assignmentId);
      const twice = await manager.agent.post(PATH).send(body(assignmentId));

      for (const response of [early, cancelled, twice]) {
        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ code: 'ASSIGNMENT_NOT_ACTIVE' });
      }
    });

    it('refuses unknown assignments and bad dates (RET-I06, RET-2)', async () => {
      const { assignmentId } = await active();
      const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

      const unknown = await manager.agent.post(PATH).send(body(UNKNOWN));
      const future = await manager.agent
        .post(PATH)
        .send(body(assignmentId, { returnedOn: tomorrow }));
      const early = await manager.agent
        .post(PATH)
        .send(body(assignmentId, { returnedOn: '2020-01-01' }));
      const malformed = await manager.agent
        .post(PATH)
        .send(body(assignmentId, { returnedOn: '11/12/2026' }));

      expect(unknown.status).toBe(400);
      expect(unknown.body).toMatchObject({ code: 'INVALID_ASSIGNMENT' });
      expect(future.body).toMatchObject({ code: 'INVALID_RETURN_DATE' });
      expect(early.body).toMatchObject({ code: 'INVALID_RETURN_DATE' });
      expect(malformed.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await auditCount('return.create')).toBe(0);
    });

    it('refuses fields the client may not set (RET-I12)', async () => {
      const { assignmentId } = await active();

      const status = await manager.agent
        .post(PATH)
        .send(body(assignmentId, { status: 'completed' }));
      const inspector = await manager.agent
        .post(PATH)
        .send(body(assignmentId, { inspectedById: UNKNOWN }));
      const blank = await manager.agent.post(PATH).send(body(assignmentId, { remarks: '   ' }));
      const long = await manager.agent
        .post(PATH)
        .send(body(assignmentId, { damageNotes: 'x'.repeat(1001) }));

      for (const response of [status, inspector, blank, long]) {
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      }
    });
  });

  describe('inspection (BR-20, RET-4)', () => {
    it('makes the asset Available again with the inspected condition (RET-I03)', async () => {
      const { assetId, assignmentId } = await active();
      const returned = await processReturn(assignmentId);

      const response = await manager.agent
        .post(`${PATH}/${returned.id}/inspect`)
        .send({ outcome: 'available', condition: 'good', notes: 'Cleaned' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        status: 'completed',
        inspectionOutcome: 'available',
        inspectionCondition: 'good',
        inspectionNotes: 'Cleaned',
        inspectedBy: 'am@example.test',
      });
      expect(await assetRow(assetId)).toEqual({ status: 'AVAILABLE', condition: 'GOOD' });
      expect(await auditCount('return.inspect')).toBe(1);
      const again = await manager.agent.post(ASSIGNMENTS).send({
        assetId,
        employeeId: holder.employeeId,
        allocatedOn: today(),
        condition: 'good',
      });
      expect(again.status).toBe(201);
    });

    it('sends the asset to maintenance or marks it lost, which needs notes (RET-I04)', async () => {
      const first = await active();
      const second = await active();
      const toMaintenance = await processReturn(first.assignmentId);
      const toLost = await processReturn(second.assignmentId);

      const maintenance = await manager.agent
        .post(`${PATH}/${toMaintenance.id}/inspect`)
        .send({ outcome: 'maintenance', condition: 'damaged' });
      const lostWithoutNotes = await manager.agent
        .post(`${PATH}/${toLost.id}/inspect`)
        .send({ outcome: 'lost', condition: 'damaged' });
      const lost = await manager.agent
        .post(`${PATH}/${toLost.id}/inspect`)
        .send({ outcome: 'lost', condition: 'damaged', notes: 'Box was empty' });

      expect(maintenance.status).toBe(200);
      expect((await assetRow(first.assetId)).status).toBe('MAINTENANCE');
      expect(lostWithoutNotes.status).toBe(400);
      expect(lostWithoutNotes.body).toMatchObject({ code: 'NOTES_REQUIRED' });
      expect(lost.status).toBe(200);
      expect((await assetRow(second.assetId)).status).toBe('LOST');
    });

    it('refuses a second inspection and an unknown outcome (RET-I07)', async () => {
      const { assignmentId } = await active();
      const returned = await processReturn(assignmentId);
      await manager.agent
        .post(`${PATH}/${returned.id}/inspect`)
        .send({ outcome: 'available', condition: 'good' });

      const twice = await manager.agent
        .post(`${PATH}/${returned.id}/inspect`)
        .send({ outcome: 'maintenance', condition: 'fair' });
      const unknownOutcome = await manager.agent
        .post(`${PATH}/${returned.id}/inspect`)
        .send({ outcome: 'retired', condition: 'fair' });
      const missing = await manager.agent
        .post(`${PATH}/${UNKNOWN}/inspect`)
        .send({ outcome: 'available', condition: 'good' });

      expect(twice.status).toBe(409);
      expect(twice.body).toMatchObject({ code: 'INVALID_RETURN_STATE' });
      expect(unknownOutcome.status).toBe(400);
      expect(missing.status).toBe(404);
      expect((await manager.agent.get(`${PATH}/${UNKNOWN}`)).status).toBe(404);
      expect((await manager.agent.get(`${PATH}/not-a-uuid`)).status).toBe(400);
    });
  });

  describe('concurrency and transactions', () => {
    it('lets only one of two simultaneous returns win (RET-I08, T87)', async () => {
      const { assignmentId } = await active();

      const results = await Promise.all([
        manager.agent.post(PATH).send(body(assignmentId)),
        manager.agent.post(PATH).send(body(assignmentId)),
      ]);

      expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
      expect(await testApp.prisma.assetReturn.count()).toBe(1);
    });

    it('lets only one of two simultaneous inspections win', async () => {
      const { assignmentId } = await active();
      const returned = await processReturn(assignmentId);

      const results = await Promise.all([
        manager.agent
          .post(`${PATH}/${returned.id}/inspect`)
          .send({ outcome: 'available', condition: 'good' }),
        admin
          .post(`${PATH}/${returned.id}/inspect`)
          .send({ outcome: 'maintenance', condition: 'fair' }),
      ]);

      expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
      expect(await auditCount('return.inspect')).toBe(1);
    });

    it('rolls everything back when the audit write fails (RET-I09, BR-15)', async () => {
      const { assetId, assignmentId } = await active();
      const record = jest
        .spyOn(AuditService.prototype, 'record')
        .mockRejectedValueOnce(new Error('synthetic audit failure'));

      const response = await manager.agent.post(PATH).send(body(assignmentId));
      record.mockRestore();

      expect(response.status).toBe(500);
      expect((await assetRow(assetId)).status).toBe('ASSIGNED');
      expect(await testApp.prisma.assetReturn.count()).toBe(0);
      const assignment = await testApp.prisma.assetAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
      });
      expect(assignment.status).toBe('ACTIVE');
      expect(
        await testApp.prisma.assetLifecycleEvent.count({
          where: { assetId, toStatus: 'PENDING_INSPECTION' },
        }),
      ).toBe(0);
    });
  });

  describe('reading', () => {
    it('lists with filters and paging, and gives an employee their own (RET-I10)', async () => {
      const first = await active();
      const second = await active();
      const firstReturn = await processReturn(first.assignmentId);
      const secondReturn = await processReturn(second.assignmentId);
      await manager.agent
        .post(`${PATH}/${secondReturn.id}/inspect`)
        .send({ outcome: 'available', condition: 'good' });

      const all = (await manager.agent.get(PATH)).body as ReturnList;
      const pending = (await manager.agent.get(`${PATH}?status=pending_inspection`))
        .body as ReturnList;
      const byAsset = (await manager.agent.get(`${PATH}?assetId=${first.assetId}`))
        .body as ReturnList;
      const byEmployee = (await manager.agent.get(`${PATH}?employeeId=${holder.employeeId ?? ''}`))
        .body as ReturnList;
      const paged = (await manager.agent.get(`${PATH}?page=2&pageSize=1`)).body as ReturnList;
      const mine = await holder.agent.get('/api/v1/me/returns');
      const one = await holder.agent.get(`${PATH}/${firstReturn.id}`);

      expect(all.totalItems).toBe(2);
      expect(pending.items.map((item) => item.id)).toEqual([firstReturn.id]);
      expect(byAsset.items.map((item) => item.id)).toEqual([firstReturn.id]);
      expect(byEmployee.totalItems).toBe(2);
      expect(paged.items).toHaveLength(1);
      expect(mine.status).toBe(200);
      expect((mine.body as ReturnList).totalItems).toBe(2);
      expect(one.status).toBe(200);
      expect((await manager.agent.get(`${PATH}?status=lost`)).status).toBe(400);
    });

    it('lets an employee be deactivated once their asset is returned (RET-I11, FUN-21)', async () => {
      const { assignmentId } = await active();
      const id = holder.employeeId ?? UNKNOWN;
      const read = async () =>
        (await admin.get(`/api/v1/employees/${id}`)).body as { updatedAt: string };

      const refused = await admin
        .patch(`/api/v1/employees/${id}/status`)
        .send({ isActive: false, expectedUpdatedAt: (await read()).updatedAt });
      await processReturn(assignmentId);
      const allowed = await admin
        .patch(`/api/v1/employees/${id}/status`)
        .send({ isActive: false, expectedUpdatedAt: (await read()).updatedAt });

      expect(refused.body).toMatchObject({ code: 'EMPLOYEE_HOLDS_ASSETS' });
      expect(allowed.status).toBe(200);
    });
  });

  describe('acknowledgement (RET-3)', () => {
    it('lets the returning employee acknowledge once, without blocking inspection', async () => {
      const { assignmentId } = await active();
      const returned = await processReturn(assignmentId);
      await manager.agent
        .post(`${PATH}/${returned.id}/inspect`)
        .send({ outcome: 'available', condition: 'good' });

      const first = await holder.agent.post(`${PATH}/${returned.id}/acknowledge`);
      const twice = await holder.agent.post(`${PATH}/${returned.id}/acknowledge`);

      expect(first.status).toBe(200);
      expect((first.body as Return).acknowledgedAt).not.toBeNull();
      expect((first.body as Return).status).toBe('completed');
      expect(twice.status).toBe(409);
      expect(twice.body).toMatchObject({ code: 'ALREADY_ACKNOWLEDGED' });
      expect(await auditCount('return.acknowledge')).toBe(1);
    });
  });

  describe('security', () => {
    it.each(ROLE_CODES)('%s calling every return endpoint (RET-S01)', async (role) => {
      const who = await caller(`${role}-x@example.test`, role, itDepartment);
      const { assignmentId } = await active();
      const pending = await processReturn((await active()).assignmentId);

      const list = await who.agent.get(PATH);
      const create = await who.agent.post(PATH).send(body(assignmentId));
      const inspect = await who.agent
        .post(`${PATH}/${pending.id}/inspect`)
        .send({ outcome: 'maintenance', condition: 'fair' });
      const acknowledge = await who.agent.post(`${PATH}/${pending.id}/acknowledge`);
      const mine = await who.agent.get('/api/v1/me/returns');

      const reads = ['super_admin', 'asset_manager', 'it_support', 'department_manager'];
      const manages = ['super_admin', 'asset_manager'];
      expect(list.status).toBe(reads.includes(role) ? 200 : 403);
      expect(create.status).toBe(manages.includes(role) ? 201 : 403);
      expect(inspect.status).toBe(manages.includes(role) ? 200 : 403);
      // Every role may acknowledge, but only its own return: this one is the holder's.
      expect(acknowledge.status).toBe(404);
      expect(mine.status).toBe(200);
    });

    it('refuses anonymous, pending-password and deactivated callers', async () => {
      const { assignmentId } = await active();
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['asset_manager'],
        mustChangePassword: true,
      });
      const pendingPassword = await signIn(testApp.server, 'pending@example.test');
      const gone = await caller('gone@example.test', 'asset_manager', undefined);
      await testApp.prisma.user.update({
        where: { email: 'gone@example.test' },
        data: { isActive: false },
      });

      expect((await request(testApp.server).get(PATH)).status).toBe(401);
      expect((await pendingPassword.post(PATH).send(body(assignmentId))).status).toBe(403);
      expect((await gone.agent.post(PATH).send(body(assignmentId))).status).toBe(401);
    });

    it('refuses processing or inspecting the return of an asset one holds (RET-S02, SOD-3)', async () => {
      const own = await active(manager);
      const self = await manager.agent.post(PATH).send(body(own.assignmentId));
      const byAdmin = await admin.post(PATH).send(body(own.assignmentId));
      const selfInspect = await manager.agent
        .post(`${PATH}/${(byAdmin.body as Return).id}/inspect`)
        .send({ outcome: 'available', condition: 'good' });

      expect(self.status).toBe(403);
      expect(self.body).toMatchObject({ code: 'SELF_RETURN' });
      expect(byAdmin.status).toBe(201);
      expect(selfInspect.status).toBe(403);
      expect(selfInspect.body).toMatchObject({ code: 'SELF_RETURN' });
    });

    it('lets only the returning employee acknowledge (RET-S03, T88)', async () => {
      const { assignmentId } = await active();
      const returned = await processReturn(assignmentId);
      const stranger = await caller('stranger@example.test', 'employee', itDepartment);
      const unlinked = await caller('unlinked@example.test', 'employee', undefined);

      expect((await stranger.agent.post(`${PATH}/${returned.id}/acknowledge`)).status).toBe(404);
      expect((await unlinked.agent.post(`${PATH}/${returned.id}/acknowledge`)).status).toBe(403);
      expect((await unlinked.agent.get('/api/v1/me/returns')).status).toBe(403);
      expect((await holder.agent.post(`${PATH}/${UNKNOWN}/acknowledge`)).status).toBe(404);
    });

    it('shows an employee only their own returns and logs the rest (RET-S04)', async () => {
      const other = await caller('other@example.test', 'employee', itDepartment);
      const mine = await processReturn((await active()).assignmentId);
      const theirs = await processReturn((await active(other)).assignmentId);
      const warn = jest.spyOn(Logger.prototype, 'warn');

      const own = await holder.agent.get(`${PATH}/${mine.id}`);
      const foreign = await holder.agent.get(`${PATH}/${theirs.id}`);
      const list = (await holder.agent.get('/api/v1/me/returns')).body as ReturnList;

      expect(own.status).toBe(200);
      expect(foreign.status).toBe(404);
      expect(list.items.map((item) => item.id)).toEqual([mine.id]);
      const logged = warn.mock.calls.map((call) => JSON.stringify(call));
      expect(logged.some((line) => line.includes('authz.denied') && line.includes(theirs.id))).toBe(
        true,
      );
      warn.mockRestore();
    });

    it("limits a Department Manager to its department's returns (RET-S05)", async () => {
      const approver = await caller('dm@example.test', 'department_manager', itDepartment);
      const outsider = await caller('hr@example.test', 'employee', hrDepartment);
      const inside = await processReturn((await active()).assignmentId);
      const outside = await processReturn((await active(outsider)).assignmentId);

      const list = (await approver.agent.get(PATH)).body as ReturnList;

      expect(list.items.map((item) => item.id)).toEqual([inside.id]);
      expect((await approver.agent.get(`${PATH}/${outside.id}`)).status).toBe(404);
    });

    it('refuses state changes from a foreign origin (RET-S06)', async () => {
      const { assignmentId } = await active();

      const response = await manager.agent
        .post(PATH)
        .set('Origin', 'https://evil.example')
        .send(body(assignmentId));

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'ORIGIN_NOT_ALLOWED' });
      expect(WEB_ORIGIN).not.toBe('https://evil.example');
    });

    it('keeps free text out of the audit rows (RET-S07, T89)', async () => {
      const { assignmentId } = await active();
      const returned = (
        await manager.agent
          .post(PATH)
          .send(body(assignmentId, { damageNotes: 'SECRET-DAMAGE', remarks: 'SECRET-REMARK' }))
      ).body as Return;
      await manager.agent
        .post(`${PATH}/${returned.id}/inspect`)
        .send({ outcome: 'lost', condition: 'damaged', notes: 'SECRET-NOTES' });

      const rows = await testApp.prisma.auditLog.findMany({
        where: { action: { startsWith: 'return.' } },
      });

      expect(rows).toHaveLength(2);
      expect(JSON.stringify(rows)).not.toMatch(/SECRET-/);
    });
  });
});
