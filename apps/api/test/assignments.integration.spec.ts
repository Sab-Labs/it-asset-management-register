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
const PATH = '/api/v1/assignments';
const ASSETS = '/api/v1/assets';

interface Assignment {
  id: string;
  status: string;
  asset: { id: string; assetTag: string; name: string };
  employee: { id: string; employeeCode: string; fullName: string };
  allocatedOn: string;
  condition: string;
  remarks: string | null;
  allocatedBy: string | null;
  allocatedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  acknowledgedAt: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

interface AssignmentList {
  items: Assignment[];
  totalItems: number;
}

interface Asset {
  id: string;
  status: string;
  updatedAt: string;
  currentAssignment: { id: string; status: string; employee: { id: string } } | null;
}

interface Caller {
  agent: TestAgent;
  employeeId: string | undefined;
}

describe('asset allocation endpoints', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let manager: Caller;
  let itDepartment: string;
  let hrDepartment: string;
  let monitorCategory: string;
  let holder: Caller;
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

  async function employee(
    code: string,
    departmentId: string | null = itDepartment,
  ): Promise<string> {
    return (
      await testApp.prisma.employee.create({
        data: {
          employeeCode: code,
          fullName: `Synthetic ${code}`,
          email: `${code}@example.test`,
          departmentId,
        },
      })
    ).id;
  }

  async function asset(changes: Record<string, unknown> = {}): Promise<Asset> {
    const response = await manager.agent.post(ASSETS).send({
      name: 'Synthetic monitor',
      categoryId: monitorCategory,
      condition: 'good',
      purchaseDate: '2026-01-15',
      ...changes,
    });
    expect(response.status).toBe(201);
    return response.body as Asset;
  }

  function body(
    assetId: string,
    employeeId: string | undefined,
    changes: Record<string, unknown> = {},
  ) {
    return { assetId, employeeId, allocatedOn: today(), condition: 'good', ...changes };
  }

  async function allocate(assetId: string, employeeId: string | undefined): Promise<Assignment> {
    const response = await manager.agent.post(PATH).send(body(assetId, employeeId));
    expect(response.status).toBe(201);
    return response.body as Assignment;
  }

  async function assetStatus(id: string): Promise<string> {
    return (await testApp.prisma.asset.findUniqueOrThrow({ where: { id } })).status;
  }

  async function auditCount(action: string): Promise<number> {
    return testApp.prisma.auditLog.count({ where: { action } });
  }

  async function approvalOn(): Promise<void> {
    await testApp.prisma.organizationSettings.updateMany({
      data: { allocationApprovalEnabled: true },
    });
  }

  describe('allocate and acknowledge', () => {
    it('reserves the asset, records one event and one audit row (ALC-I01)', async () => {
      const item = await asset();

      const created = await allocate(item.id, holder.employeeId);

      expect(created).toMatchObject({
        status: 'pending_acknowledgement',
        asset: { id: item.id },
        employee: { id: holder.employeeId },
        allocatedOn: today(),
        condition: 'good',
        allocatedBy: 'am@example.test',
        acknowledgedAt: null,
      });
      expect(await assetStatus(item.id)).toBe('RESERVED');
      const events = await testApp.prisma.assetLifecycleEvent.findMany({
        where: { assetId: item.id },
      });
      expect(events.map((event) => event.toStatus)).toEqual(['AVAILABLE', 'RESERVED']);
      expect(await auditCount('assignment.create')).toBe(1);
    });

    it('lets the employee acknowledge, making the asset Assigned (ALC-I02)', async () => {
      const item = await asset();
      const created = await allocate(item.id, holder.employeeId);

      const response = await holder.agent.post(`${PATH}/${created.id}/acknowledge`).send({});

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ status: 'active' });
      expect((response.body as Assignment).acknowledgedAt).not.toBeNull();
      expect(await assetStatus(item.id)).toBe('ASSIGNED');
      expect(await auditCount('assignment.acknowledge')).toBe(1);
      const shown = (await manager.agent.get(`${ASSETS}/${item.id}`)).body as Asset;
      expect(shown.currentAssignment).toMatchObject({ id: created.id, status: 'active' });
    });

    it('keeps remarks and trims them', async () => {
      const item = await asset();
      const response = await manager.agent
        .post(PATH)
        .send(body(item.id, holder.employeeId, { remarks: '  With charger  ', condition: 'fair' }));

      expect(response.body).toMatchObject({ remarks: 'With charger', condition: 'fair' });
    });
  });

  describe('approval (FUN-13)', () => {
    it('waits for approval, then for acknowledgement (ALC-I03)', async () => {
      await approvalOn();
      const approver = await caller('dm@example.test', 'department_manager', itDepartment);
      const item = await asset();
      const created = await allocate(item.id, holder.employeeId);
      expect(created.status).toBe('pending_approval');
      expect(await assetStatus(item.id)).toBe('RESERVED');

      const early = await holder.agent.post(`${PATH}/${created.id}/acknowledge`).send({});
      const approved = await approver.agent.post(`${PATH}/${created.id}/approve`).send({});

      expect(early.status).toBe(409);
      expect(early.body).toMatchObject({ code: 'INVALID_ASSIGNMENT_STATE' });
      expect(approved.status).toBe(200);
      expect(approved.body).toMatchObject({
        status: 'pending_acknowledgement',
        decidedBy: 'dm@example.test',
      });
      expect(await auditCount('assignment.approve')).toBe(1);
    });

    it('frees the asset when rejected, and needs a reason', async () => {
      await approvalOn();
      const approver = await caller('dm@example.test', 'department_manager', itDepartment);
      const item = await asset();
      const created = await allocate(item.id, holder.employeeId);

      const missing = await approver.agent.post(`${PATH}/${created.id}/reject`).send({});
      const rejected = await approver.agent
        .post(`${PATH}/${created.id}/reject`)
        .send({ reason: 'Not budgeted' });

      expect(missing.status).toBe(400);
      expect(missing.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(rejected.status).toBe(200);
      expect(rejected.body).toMatchObject({ status: 'rejected', decisionReason: 'Not budgeted' });
      expect(await assetStatus(item.id)).toBe('AVAILABLE');
      expect(await auditCount('assignment.reject')).toBe(1);
    });

    // CC-01: a department alone is not enough; someone in it must be able to approve.
    describe('eligible approvers (CC-01)', () => {
      async function expectNoApprover(employeeId: string | undefined): Promise<void> {
        const item = await asset();

        const response = await manager.agent.post(PATH).send(body(item.id, employeeId));

        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ code: 'NO_APPROVER' });
        expect(await assetStatus(item.id)).toBe('AVAILABLE');
        expect(await testApp.prisma.assetAssignment.count({ where: { assetId: item.id } })).toBe(0);
        expect(await auditCount('assignment.create')).toBe(0);
      }

      it('refuses when nobody in the assignee department may approve', async () => {
        await approvalOn();
        await caller('dm-hr@example.test', 'department_manager', hrDepartment);

        await expectNoApprover(holder.employeeId);
      });

      it('does not count the assignee as their own approver (SOD-2)', async () => {
        await approvalOn();
        const onlyManager = await caller('dm@example.test', 'department_manager', itDepartment);

        await expectNoApprover(onlyManager.employeeId);
      });

      it('does not count a deactivated manager', async () => {
        await approvalOn();
        await caller('dm@example.test', 'department_manager', itDepartment);
        await testApp.prisma.user.update({
          where: { email: 'dm@example.test' },
          data: { isActive: false },
        });

        await expectNoApprover(holder.employeeId);
      });

      it('does not count a user in the department without the approve permission', async () => {
        await approvalOn();
        await caller('it-staff@example.test', 'it_support', itDepartment);

        await expectNoApprover(holder.employeeId);
      });

      it('accepts when one eligible manager exists, and that manager can approve', async () => {
        await approvalOn();
        const approver = await caller('dm@example.test', 'department_manager', itDepartment);
        const item = await asset();

        const created = await allocate(item.id, holder.employeeId);
        const approved = await approver.agent.post(`${PATH}/${created.id}/approve`).send({});

        expect(created.status).toBe('pending_approval');
        expect(approved.status).toBe(200);
      });

      it('ignores approvers while approval is off', async () => {
        const item = await asset();

        const created = await allocate(item.id, holder.employeeId);

        expect(created.status).toBe('pending_acknowledgement');
      });
    });

    it('refuses an assignee with no department while approval is on (ALC-3)', async () => {
      await approvalOn();
      const item = await asset();
      const nowhere = await employee('E-NOWHERE', null);

      const response = await manager.agent.post(PATH).send(body(item.id, nowhere));

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'NO_APPROVER' });
      expect(await assetStatus(item.id)).toBe('AVAILABLE');
    });
  });

  describe('cancel', () => {
    it('frees the asset while pending, and refuses once active (ALC-I04)', async () => {
      const item = await asset();
      const pending = await allocate(item.id, holder.employeeId);

      const noReason = await manager.agent.post(`${PATH}/${pending.id}/cancel`).send({});
      const cancelled = await manager.agent
        .post(`${PATH}/${pending.id}/cancel`)
        .send({ reason: 'Wrong person' });

      expect(noReason.status).toBe(400);
      expect(cancelled.status).toBe(200);
      expect(cancelled.body).toMatchObject({
        status: 'cancelled',
        cancelReason: 'Wrong person',
        cancelledBy: 'am@example.test',
      });
      expect(await assetStatus(item.id)).toBe('AVAILABLE');

      const again = await allocate(item.id, holder.employeeId);
      await holder.agent.post(`${PATH}/${again.id}/acknowledge`).send({});
      const late = await manager.agent.post(`${PATH}/${again.id}/cancel`).send({ reason: 'Late' });

      expect(late.status).toBe(409);
      expect(late.body).toMatchObject({ code: 'INVALID_ASSIGNMENT_STATE' });
      expect(await auditCount('assignment.cancel')).toBe(1);
    });
  });

  describe('refusals', () => {
    it('refuses an asset that is not Available (ALC-I05, BR-13)', async () => {
      const reserved = await asset();
      await allocate(reserved.id, holder.employeeId);
      const lost = await asset();
      await manager.agent
        .patch(`${ASSETS}/${lost.id}/status`)
        .send({ status: 'lost', reason: 'Missing', expectedUpdatedAt: lost.updatedAt });
      const other = await employee('E-OTHER');

      for (const id of [reserved.id, lost.id]) {
        const response = await manager.agent.post(PATH).send(body(id, other));
        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ code: 'ASSET_NOT_AVAILABLE' });
      }
    });

    it('refuses unknown or inactive references (ALC-I06, BR-17)', async () => {
      const item = await asset();
      const inactive = await employee('E-GONE');
      await testApp.prisma.employee.update({
        where: { id: inactive },
        data: { employmentStatus: 'INACTIVE' },
      });
      const unknown = '00000000-0000-4000-8000-000000000000';

      const noAsset = await manager.agent.post(PATH).send(body(unknown, holder.employeeId));
      const noEmployee = await manager.agent.post(PATH).send(body(item.id, unknown));
      const gone = await manager.agent.post(PATH).send(body(item.id, inactive));
      await testApp.prisma.assetCategory.update({
        where: { id: monitorCategory },
        data: { isActive: false },
      });
      const category = await manager.agent.post(PATH).send(body(item.id, holder.employeeId));

      expect([noAsset.status, noAsset.body]).toEqual([
        400,
        expect.objectContaining({ code: 'INVALID_ASSET' }),
      ]);
      expect([noEmployee.status, noEmployee.body]).toEqual([
        400,
        expect.objectContaining({ code: 'INVALID_EMPLOYEE' }),
      ]);
      expect([gone.status, gone.body]).toEqual([
        409,
        expect.objectContaining({ code: 'EMPLOYEE_INACTIVE' }),
      ]);
      expect([category.status, category.body]).toEqual([
        409,
        expect.objectContaining({ code: 'CATEGORY_INACTIVE' }),
      ]);
      expect(await assetStatus(item.id)).toBe('AVAILABLE');
    });

    it.each([
      ['in the future', '2999-01-01'],
      ['before the purchase date', '2026-01-14'],
    ])('refuses an allocation date %s (ALC-I07)', async (_label, allocatedOn) => {
      const item = await asset();

      const response = await manager.agent
        .post(PATH)
        .send(body(item.id, holder.employeeId, { allocatedOn }));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'INVALID_ALLOCATION_DATE' });
    });

    it('accepts the purchase date itself', async () => {
      const item = await asset();
      const response = await manager.agent
        .post(PATH)
        .send(body(item.id, holder.employeeId, { allocatedOn: '2026-01-15' }));
      expect(response.status).toBe(201);
    });

    it.each([
      ['status', { status: 'active' }],
      ['allocator', { allocatedById: '00000000-0000-4000-8000-000000000000' }],
      ['bad condition', { condition: 'shiny' }],
      ['bad date', { allocatedOn: '11/12/2026' }],
      ['blank remarks', { remarks: '   ' }],
    ])('refuses %s in the body (ALC-I13, T83)', async (_label, changes) => {
      const item = await asset();
      const response = await manager.agent
        .post(PATH)
        .send(body(item.id, holder.employeeId, changes));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  describe('concurrency and transactions', () => {
    it('lets only one of two simultaneous allocations win (ALC-I08, T79)', async () => {
      const item = await asset();
      const other = await employee('E-RIVAL');

      const results = await Promise.all([
        manager.agent.post(PATH).send(body(item.id, holder.employeeId)),
        manager.agent.post(PATH).send(body(item.id, other)),
      ]);

      expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
      expect(await testApp.prisma.assetAssignment.count({ where: { assetId: item.id } })).toBe(1);
    });

    it('lets only one of two simultaneous acknowledgements win (ALC-I09)', async () => {
      const item = await asset();
      const created = await allocate(item.id, holder.employeeId);

      const results = await Promise.all([
        holder.agent.post(`${PATH}/${created.id}/acknowledge`).send({}),
        holder.agent.post(`${PATH}/${created.id}/acknowledge`).send({}),
      ]);

      expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
      expect(await auditCount('assignment.acknowledge')).toBe(1);
    });

    it('lets approval and cancellation race with one winner', async () => {
      await approvalOn();
      const approver = await caller('dm@example.test', 'department_manager', itDepartment);
      const item = await asset();
      const created = await allocate(item.id, holder.employeeId);

      const results = await Promise.all([
        approver.agent.post(`${PATH}/${created.id}/approve`).send({}),
        manager.agent.post(`${PATH}/${created.id}/cancel`).send({ reason: 'Race' }),
      ]);

      expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
    });

    it('rolls everything back when the audit write fails (ALC-I10, BR-15)', async () => {
      const item = await asset();
      const record = jest
        .spyOn(AuditService.prototype, 'record')
        .mockRejectedValueOnce(new Error('synthetic audit failure'));

      const response = await manager.agent.post(PATH).send(body(item.id, holder.employeeId));
      record.mockRestore();

      expect(response.status).toBe(500);
      expect(await assetStatus(item.id)).toBe('AVAILABLE');
      expect(await testApp.prisma.assetAssignment.count()).toBe(0);
      expect(await testApp.prisma.assetLifecycleEvent.count({ where: { assetId: item.id } })).toBe(
        1,
      );
    });

    it('lets an asset be allocated again once the earlier assignment is closed', async () => {
      const item = await asset();
      const first = await allocate(item.id, holder.employeeId);
      await manager.agent.post(`${PATH}/${first.id}/cancel`).send({ reason: 'Redo' });

      const second = await manager.agent.post(PATH).send(body(item.id, holder.employeeId));

      expect(second.status).toBe(201);
    });
  });

  describe('reading', () => {
    it('lists with filters, paging and an employee history (ALC-I11, US-28)', async () => {
      const first = await asset({ name: 'First' });
      const second = await asset({ name: 'Second' });
      const old = await allocate(first.id, holder.employeeId);
      await manager.agent.post(`${PATH}/${old.id}/cancel`).send({ reason: 'Redo' });
      const current = await allocate(second.id, holder.employeeId);
      const other = await employee('E-OTHER');
      const third = await asset({ name: 'Third' });
      await allocate(third.id, other);

      const history = (await manager.agent.get(`${PATH}?employeeId=${holder.employeeId ?? ''}`))
        .body as AssignmentList;
      const cancelled = (await manager.agent.get(`${PATH}?status=cancelled`))
        .body as AssignmentList;
      const byAsset = (await manager.agent.get(`${PATH}?assetId=${second.id}`))
        .body as AssignmentList;
      const paged = (await manager.agent.get(`${PATH}?pageSize=2&page=2`)).body as AssignmentList;
      const single = await manager.agent.get(`${PATH}/${current.id}`);
      const missing = await manager.agent.get(`${PATH}/00000000-0000-4000-8000-000000000000`);
      const badFilter = await manager.agent.get(`${PATH}?status=lost`);

      expect(history.items.map((item) => item.id).sort()).toEqual([old.id, current.id].sort());
      expect(cancelled.items.map((item) => item.id)).toEqual([old.id]);
      expect(byAsset.items.map((item) => item.id)).toEqual([current.id]);
      expect(paged).toMatchObject({ totalItems: 3 });
      expect(paged.items).toHaveLength(1);
      expect(single.status).toBe(200);
      expect(missing.status).toBe(404);
      expect(badFilter.status).toBe(400);
    });

    it('gives an employee their own assignments at /me/assignments', async () => {
      const mine = await allocate((await asset()).id, holder.employeeId);
      await allocate((await asset()).id, await employee('E-OTHER'));

      const response = await holder.agent.get('/api/v1/me/assignments');

      expect(response.status).toBe(200);
      expect((response.body as AssignmentList).items.map((item) => item.id)).toEqual([mine.id]);
    });
  });

  describe('employees holding assets (FUN-21, BR-07)', () => {
    it('cannot be deactivated until the assignment is closed (ALC-I12)', async () => {
      const item = await asset();
      const created = await allocate(item.id, holder.employeeId);
      const id = holder.employeeId ?? '';
      const read = async () =>
        (await admin.get(`/api/v1/employees/${id}`)).body as { updatedAt: string };

      const refused = await admin
        .patch(`/api/v1/employees/${id}/status`)
        .send({ isActive: false, expectedUpdatedAt: (await read()).updatedAt });
      await manager.agent.post(`${PATH}/${created.id}/cancel`).send({ reason: 'Leaving' });
      const allowed = await admin
        .patch(`/api/v1/employees/${id}/status`)
        .send({ isActive: false, expectedUpdatedAt: (await read()).updatedAt });

      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'EMPLOYEE_HOLDS_ASSETS' });
      expect(allowed.status).toBe(200);
    });
  });

  describe('security', () => {
    it.each(ROLE_CODES)('%s calling every assignment endpoint (ALC-S01)', async (role) => {
      const item = await asset();
      const pending = await allocate(item.id, holder.employeeId);
      const target = await employee('E-TARGET');
      const spare = await asset();
      const who = await caller(`${role}-x@example.test`, role, itDepartment);

      const list = await who.agent.get(PATH);
      const create = await who.agent.post(PATH).send(body(spare.id, target));
      const approve = await who.agent.post(`${PATH}/${pending.id}/approve`).send({});
      const mine = await who.agent.get('/api/v1/me/assignments');

      const reads = ['super_admin', 'asset_manager', 'it_support', 'department_manager'];
      const manages = ['super_admin', 'asset_manager'];
      const approves = ['super_admin', 'department_manager'];
      expect(list.status).toBe(reads.includes(role) ? 200 : 403);
      expect(create.status).toBe(manages.includes(role) ? 201 : 403);
      // Approval is off, so a holder of the permission meets the state check instead.
      expect(approve.status).toBe(approves.includes(role) ? 409 : 403);
      expect(mine.status).toBe(200);
    });

    it('refuses own-scope access to a user with no employee record (ALC-S01)', async () => {
      const item = await asset();
      const pending = await allocate(item.id, holder.employeeId);
      const unlinked = await caller('unlinked@example.test', 'employee', undefined);

      expect((await unlinked.agent.get('/api/v1/me/assignments')).status).toBe(403);
      expect((await unlinked.agent.get(`${PATH}/${pending.id}`)).status).toBe(403);
      expect((await unlinked.agent.post(`${PATH}/${pending.id}/acknowledge`)).status).toBe(403);
      expect(await assetStatus(item.id)).toBe('RESERVED');
    });

    it('answers 404 for an unknown assignment on every step', async () => {
      const unknown = '00000000-0000-4000-8000-000000000000';

      expect((await admin.get(`${PATH}/${unknown}`)).status).toBe(404);
      expect((await admin.post(`${PATH}/${unknown}/approve`).send({})).status).toBe(404);
      expect(
        (await admin.post(`${PATH}/${unknown}/reject`).send({ reason: 'Synthetic' })).status,
      ).toBe(404);
      expect(
        (await manager.agent.post(`${PATH}/${unknown}/cancel`).send({ reason: 'Synthetic' }))
          .status,
      ).toBe(404);
      expect((await holder.agent.post(`${PATH}/${unknown}/acknowledge`)).status).toBe(404);
      expect((await admin.get(`${PATH}/not-a-uuid`)).status).toBe(400);
    });

    it('refuses anonymous, pending-password and deactivated callers', async () => {
      const item = await asset();
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['asset_manager'],
        mustChangePassword: true,
      });
      const pending = await signIn(testApp.server, 'pending@example.test');
      const gone = await caller('gone@example.test', 'asset_manager', undefined);
      await testApp.prisma.user.update({
        where: { email: 'gone@example.test' },
        data: { isActive: false },
      });

      expect((await request(testApp.server).get(PATH)).status).toBe(401);
      expect((await pending.post(PATH).send(body(item.id, holder.employeeId))).status).toBe(403);
      expect((await gone.agent.post(PATH).send(body(item.id, holder.employeeId))).status).toBe(401);
    });

    it('refuses an allocation to oneself (ALC-S02, SOD-1)', async () => {
      const item = await asset();

      const response = await manager.agent.post(PATH).send(body(item.id, manager.employeeId));

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'SELF_ALLOCATION' });
      expect(await assetStatus(item.id)).toBe('AVAILABLE');
    });

    it('refuses a Department Manager approving their own allocation (ALC-S03, SOD-2)', async () => {
      await approvalOn();
      const approver = await caller('dm@example.test', 'department_manager', itDepartment);
      // A second manager makes the allocation approvable at all (CC-01); only they may approve it.
      await caller('dm2@example.test', 'department_manager', itDepartment);
      const created = await allocate((await asset()).id, approver.employeeId);

      const response = await approver.agent.post(`${PATH}/${created.id}/approve`).send({});

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'SELF_APPROVAL' });
    });

    it('hides another department from an approver (ALC-S04)', async () => {
      await approvalOn();
      const outsider = await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      // The IT manager makes the allocation approvable at all (CC-01); the HR one is the outsider.
      await caller('dm@example.test', 'department_manager', itDepartment);
      const created = await allocate((await asset()).id, holder.employeeId);

      const approve = await outsider.agent.post(`${PATH}/${created.id}/approve`).send({});
      const read = await outsider.agent.get(`${PATH}/${created.id}`);
      const list = (await outsider.agent.get(PATH)).body as AssignmentList;

      expect(approve.status).toBe(404);
      expect(read.status).toBe(404);
      expect(list.items).toEqual([]);
    });

    it('lets only the assigned employee acknowledge (ALC-S05, T81)', async () => {
      const created = await allocate((await asset()).id, holder.employeeId);
      const stranger = await caller('stranger@example.test', 'employee', itDepartment);
      const unlinked = await caller('unlinked@example.test', 'employee', undefined);

      const byStranger = await stranger.agent.post(`${PATH}/${created.id}/acknowledge`).send({});
      const byManager = await manager.agent.post(`${PATH}/${created.id}/acknowledge`).send({});
      const byUnlinked = await unlinked.agent.post(`${PATH}/${created.id}/acknowledge`).send({});

      expect(byStranger.status).toBe(404);
      expect(byManager.status).toBe(404);
      expect(byUnlinked.status).toBe(403);
      expect(await auditCount('assignment.acknowledge')).toBe(0);
    });

    it('shows an employee only the assets they hold, and logs the rest (ALC-S06, T82)', async () => {
      const mine = await asset({ name: 'Mine' });
      const theirs = await asset({ name: 'Theirs' });
      await allocate(mine.id, holder.employeeId);
      await allocate(theirs.id, await employee('E-OTHER'));
      const warn = jest.spyOn(Logger.prototype, 'warn');

      const list = (await holder.agent.get(ASSETS)).body as { items: Asset[] };
      const own = await holder.agent.get(`${ASSETS}/${mine.id}`);
      const history = await holder.agent.get(`${ASSETS}/${mine.id}/history`);
      const other = await holder.agent.get(`${ASSETS}/${theirs.id}`);
      const otherAssignment = await holder.agent.get(
        `${PATH}/${((await manager.agent.get(`${PATH}?assetId=${theirs.id}`)).body as AssignmentList).items[0]?.id ?? ''}`,
      );

      expect(list.items.map((item) => item.id)).toEqual([mine.id]);
      expect(own.status).toBe(200);
      expect(history.status).toBe(200);
      expect(other.status).toBe(404);
      expect(otherAssignment.status).toBe(404);
      const logged = warn.mock.calls.map((call) => JSON.stringify(call));
      expect(logged.some((line) => line.includes('authz.denied') && line.includes(theirs.id))).toBe(
        true,
      );
      warn.mockRestore();
    });

    it('lets a Department Manager see assets its employees hold, wherever they belong (ALC-S07, ALC-6)', async () => {
      const approver = await caller('dm@example.test', 'department_manager', itDepartment);
      const unplaced = await asset({ name: 'Unplaced' });
      const elsewhere = await asset({ name: 'Elsewhere', departmentId: hrDepartment });
      await allocate(unplaced.id, holder.employeeId);

      const list = (await approver.agent.get(ASSETS)).body as { items: Asset[] };

      expect(list.items.map((item) => item.id)).toEqual([unplaced.id]);
      expect((await approver.agent.get(`${ASSETS}/${unplaced.id}`)).status).toBe(200);
      expect((await approver.agent.get(`${ASSETS}/${elsewhere.id}`)).status).toBe(404);
    });

    it('keeps the documents of a held asset away from its employee (ALC-S08, ALC-4)', async () => {
      const item = await asset();
      await allocate(item.id, holder.employeeId);

      const response = await holder.agent.get(`${ASSETS}/${item.id}/documents`);

      expect(response.status).toBe(403);
    });

    it('refuses state changes from a foreign origin (ALC-S09)', async () => {
      const item = await asset();
      const created = await allocate(item.id, holder.employeeId);

      const allocation = await manager.agent
        .post(PATH)
        .set('Origin', 'https://evil.example')
        .send(body((await asset()).id, holder.employeeId));
      const acknowledgement = await holder.agent
        .post(`${PATH}/${created.id}/acknowledge`)
        .set('Origin', 'https://evil.example')
        .send({});

      expect([allocation.status, acknowledgement.status]).toEqual([403, 403]);
      expect(allocation.body).toMatchObject({ code: 'ORIGIN_NOT_ALLOWED' });
      expect(WEB_ORIGIN).not.toBe('https://evil.example');
    });
  });
});
