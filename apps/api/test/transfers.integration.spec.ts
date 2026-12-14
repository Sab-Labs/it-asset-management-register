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
const PATH = '/api/v1/transfers';
const ASSIGNMENTS = '/api/v1/assignments';
const ASSETS = '/api/v1/assets';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

interface Reference {
  id: string;
  code: string;
  name: string;
}

interface Transfer {
  id: string;
  kind: string;
  status: string;
  asset: { id: string; assetTag: string; name: string };
  fromEmployee: { id: string; employeeCode: string; fullName: string } | null;
  toEmployee: { id: string; employeeCode: string; fullName: string } | null;
  fromDepartment: Reference | null;
  toDepartment: Reference | null;
  fromLocation: Reference | null;
  toLocation: Reference | null;
  fromAssignmentId: string | null;
  toAssignmentId: string | null;
  transferDate: string;
  reason: string;
  requestedBy: string | null;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  acknowledgedAt: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  completedAt: string | null;
}

interface TransferList {
  items: Transfer[];
  totalItems: number;
}

interface Caller {
  agent: TestAgent;
  employeeId: string | undefined;
}

describe('asset transfer endpoints', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let manager: Caller;
  let holder: Caller;
  let receiver: Caller;
  let itDepartment: string;
  let hrDepartment: string;
  let headOffice: string;
  let branch: string;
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
    headOffice = (
      await testApp.prisma.location.create({ data: { code: 'HQ', name: 'Head office' } })
    ).id;
    branch = (await testApp.prisma.location.create({ data: { code: 'BR', name: 'Branch' } })).id;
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
    receiver = await caller('receiver@example.test', 'employee', itDepartment);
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

  async function asset(changes: Record<string, unknown> = {}): Promise<string> {
    const response = await manager.agent.post(ASSETS).send({
      name: 'Synthetic laptop',
      categoryId: monitorCategory,
      condition: 'good',
      purchaseDate: '2026-01-15',
      ...changes,
    });
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  /** An asset allocated to `who` and acknowledged by them: an active assignment. */
  async function held(who: Caller = holder): Promise<{ assetId: string; assignmentId: string }> {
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

  function toEmployee(assetId: string, to: Caller, changes: Record<string, unknown> = {}) {
    return {
      assetId,
      kind: 'employee',
      toEmployeeId: to.employeeId,
      transferDate: today(),
      reason: 'Synthetic reason',
      ...changes,
    };
  }

  async function transfer(
    assetId: string,
    to: Caller = receiver,
    by: TestAgent = manager.agent,
  ): Promise<Transfer> {
    const response = await by.post(PATH).send(toEmployee(assetId, to));
    expect(response.status).toBe(201);
    return response.body as Transfer;
  }

  async function approvalOn(): Promise<void> {
    await testApp.prisma.organizationSettings.updateMany({
      data: { allocationApprovalEnabled: true },
    });
  }

  async function assetRow(id: string) {
    return testApp.prisma.asset.findUniqueOrThrow({
      where: { id },
      select: { status: true, departmentId: true, locationId: true },
    });
  }

  async function assignmentStatus(id: string): Promise<string> {
    return (await testApp.prisma.assetAssignment.findUniqueOrThrow({ where: { id } })).status;
  }

  async function auditCount(action: string): Promise<number> {
    return testApp.prisma.auditLog.count({ where: { action } });
  }

  describe('employee transfers (TRF-2)', () => {
    it('keeps the holder until the receiver acknowledges, then hands over (TRF-I01)', async () => {
      const { assetId, assignmentId } = await held();

      const pending = await transfer(assetId);

      expect(pending).toMatchObject({
        kind: 'employee',
        status: 'pending_acknowledgement',
        fromEmployee: { id: holder.employeeId },
        toEmployee: { id: receiver.employeeId },
        fromAssignmentId: assignmentId,
        toAssignmentId: null,
        reason: 'Synthetic reason',
        requestedBy: 'am@example.test',
        completedAt: null,
      });
      expect(await assignmentStatus(assignmentId)).toBe('ACTIVE');
      expect((await assetRow(assetId)).status).toBe('ASSIGNED');

      const done = await receiver.agent.post(`${PATH}/${pending.id}/acknowledge`);

      expect(done.status).toBe(200);
      const completed = done.body as Transfer;
      expect(completed.status).toBe('completed');
      expect(completed.acknowledgedAt).not.toBeNull();
      expect(completed.completedAt).not.toBeNull();
      expect(await assignmentStatus(assignmentId)).toBe('TRANSFERRED');
      const created = await testApp.prisma.assetAssignment.findUniqueOrThrow({
        where: { id: completed.toAssignmentId ?? UNKNOWN },
      });
      expect(created).toMatchObject({
        employeeId: receiver.employeeId,
        status: 'ACTIVE',
        assetId,
      });
      expect(created.acknowledgedAt).not.toBeNull();
      expect((await assetRow(assetId)).status).toBe('ASSIGNED');
      expect(
        await testApp.prisma.assetLifecycleEvent.count({
          where: { assetId, reason: { startsWith: 'Transferred' } },
        }),
      ).toBe(1);
      expect(await auditCount('transfer.create')).toBe(1);
      expect(await auditCount('transfer.acknowledge')).toBe(1);
    });

    it('needs the receiving manager when approval is on, and the department follows (TRF-I02, FUN-19)', async () => {
      const itManager = await caller('dm-it@example.test', 'department_manager', itDepartment);
      const hrManager = await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      const hrEmployee = await caller('hr@example.test', 'employee', hrDepartment);
      const { assetId } = await held();
      await approvalOn();
      await testApp.prisma.asset.update({
        where: { id: assetId },
        data: { departmentId: itDepartment },
      });

      const pending = await transfer(assetId, hrEmployee);
      expect(pending.status).toBe('pending_approval');
      expect(pending.toDepartment).toMatchObject({ id: hrDepartment, code: 'HR' });

      expect((await itManager.agent.post(`${PATH}/${pending.id}/approve`).send({})).status).toBe(
        404,
      );
      expect((await hrEmployee.agent.post(`${PATH}/${pending.id}/acknowledge`)).body).toMatchObject(
        { code: 'INVALID_TRANSFER_STATE' },
      );
      const approved = await hrManager.agent.post(`${PATH}/${pending.id}/approve`).send({});
      expect(approved.status).toBe(200);
      expect(approved.body).toMatchObject({
        status: 'pending_acknowledgement',
        decidedBy: 'dm-hr@example.test',
      });

      expect((await hrEmployee.agent.post(`${PATH}/${pending.id}/acknowledge`)).status).toBe(200);
      expect((await assetRow(assetId)).departmentId).toBe(hrDepartment);
      expect(await auditCount('transfer.approve')).toBe(1);
    });

    it('needs no approval within one department even when approval is on', async () => {
      const { assetId } = await held();
      await approvalOn();

      expect((await transfer(assetId)).status).toBe('pending_acknowledgement');
    });

    it('leaves the holder untouched on rejection or cancellation (TRF-I03)', async () => {
      const hrManager = await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      const hrEmployee = await caller('hr@example.test', 'employee', hrDepartment);
      const first = await held();
      const second = await held();
      await approvalOn();
      const rejected = await transfer(first.assetId, hrEmployee);

      const noReason = await hrManager.agent.post(`${PATH}/${rejected.id}/reject`).send({});
      const reject = await hrManager.agent
        .post(`${PATH}/${rejected.id}/reject`)
        .send({ reason: 'Not needed' });

      expect(noReason.status).toBe(400);
      expect(reject.status).toBe(200);
      expect(reject.body).toMatchObject({ status: 'rejected', decisionReason: 'Not needed' });
      expect(await assignmentStatus(first.assignmentId)).toBe('ACTIVE');

      const pending = await transfer(second.assetId);
      const cancel = await manager.agent
        .post(`${PATH}/${pending.id}/cancel`)
        .send({ reason: 'Changed plans' });
      const again = await manager.agent
        .post(`${PATH}/${pending.id}/cancel`)
        .send({ reason: 'Changed plans' });

      expect(cancel.status).toBe(200);
      expect(cancel.body).toMatchObject({ status: 'cancelled', cancelledBy: 'am@example.test' });
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'INVALID_TRANSFER_STATE' });
      expect(await assignmentStatus(second.assignmentId)).toBe('ACTIVE');
      expect((await assetRow(second.assetId)).status).toBe('ASSIGNED');
      expect(await auditCount('transfer.reject')).toBe(1);
      expect(await auditCount('transfer.cancel')).toBe(1);
    });

    it('keeps the previous ownership readable (TRF-I12)', async () => {
      const { assetId, assignmentId } = await held();
      const pending = await transfer(assetId);
      await receiver.agent.post(`${PATH}/${pending.id}/acknowledge`);

      const previous = await manager.agent.get(`${ASSIGNMENTS}/${assignmentId}`);
      const record = (await manager.agent.get(`${PATH}/${pending.id}`)).body as Transfer;

      expect(previous.status).toBe(200);
      expect(previous.body).toMatchObject({
        status: 'transferred',
        employee: { id: holder.employeeId },
      });
      expect(record.fromEmployee?.id).toBe(holder.employeeId);
      expect(record.toEmployee?.id).toBe(receiver.employeeId);
    });
  });

  describe('department and location transfers', () => {
    it('complete at once and update the asset (TRF-I04)', async () => {
      const free = await asset({ departmentId: itDepartment, locationId: headOffice });
      const { assetId: heldAsset, assignmentId } = await held();

      const department = await manager.agent.post(PATH).send({
        assetId: free,
        kind: 'department',
        toDepartmentId: hrDepartment,
        transferDate: today(),
        reason: 'Reorganisation',
      });
      const location = await manager.agent.post(PATH).send({
        assetId: heldAsset,
        kind: 'location',
        toLocationId: branch,
        transferDate: today(),
        reason: 'Office move',
      });

      expect(department.status).toBe(201);
      expect(department.body).toMatchObject({
        status: 'completed',
        fromDepartment: { id: itDepartment },
        toDepartment: { id: hrDepartment },
        acknowledgedAt: null,
      });
      expect((await assetRow(free)).departmentId).toBe(hrDepartment);
      expect(location.status).toBe(201);
      expect(location.body).toMatchObject({ status: 'completed', toLocation: { id: branch } });
      expect((await assetRow(heldAsset)).locationId).toBe(branch);
      expect(await assignmentStatus(assignmentId)).toBe('ACTIVE');
      expect(await auditCount('transfer.create')).toBe(2);
    });
  });

  // CC-01: an employee transfer into another department needs someone there who may approve.
  describe('eligible approvers (CC-01)', () => {
    async function expectNoApprover(to: Caller): Promise<void> {
      const { assetId } = await held();
      await approvalOn();

      const response = await manager.agent.post(PATH).send(toEmployee(assetId, to));

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'NO_APPROVER' });
      expect(await testApp.prisma.assetTransfer.count({ where: { assetId } })).toBe(0);
      expect(await testApp.prisma.auditLog.count({ where: { action: 'transfer.create' } })).toBe(0);
    }

    it('refuses when nobody in the receiving department may approve', async () => {
      await caller('dm-it@example.test', 'department_manager', itDepartment);
      const hrEmployee = await caller('hr@example.test', 'employee', hrDepartment);

      await expectNoApprover(hrEmployee);
    });

    it('does not count the receiver as their own approver (SOD-2)', async () => {
      const onlyManager = await caller('dm-hr@example.test', 'department_manager', hrDepartment);

      await expectNoApprover(onlyManager);
    });

    it('does not count a deactivated manager or a user without the approve permission', async () => {
      await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      await testApp.prisma.user.update({
        where: { email: 'dm-hr@example.test' },
        data: { isActive: false },
      });
      await caller('hr-staff@example.test', 'it_support', hrDepartment);
      const hrEmployee = await caller('hr@example.test', 'employee', hrDepartment);

      await expectNoApprover(hrEmployee);
    });

    it('accepts when an eligible manager exists in the receiving department', async () => {
      await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      const hrEmployee = await caller('hr@example.test', 'employee', hrDepartment);
      const { assetId } = await held();
      await approvalOn();

      const response = await manager.agent.post(PATH).send(toEmployee(assetId, hrEmployee));

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ status: 'pending_approval' });
    });
  });

  describe('refusals', () => {
    it('refuses transfers the rules do not allow (TRF-I05)', async () => {
      const free = await asset({ departmentId: itDepartment, locationId: headOffice });
      const { assetId } = await held();
      await approvalOn();
      const gone = await caller('gone@example.test', 'employee', itDepartment);
      await testApp.prisma.employee.update({
        where: { id: gone.employeeId ?? UNKNOWN },
        data: { employmentStatus: 'INACTIVE' },
      });
      const homeless = await caller('homeless@example.test', 'employee', null);
      const closed = await testApp.prisma.department.create({
        data: { code: 'OLD', name: 'Old', isActive: false },
      });
      const shut = await testApp.prisma.location.create({
        data: { code: 'SHUT', name: 'Shut', isActive: false },
      });
      const send = (body: Record<string, unknown>) => manager.agent.post(PATH).send(body);
      const base = { transferDate: today(), reason: 'Synthetic' };

      const cases: [Record<string, unknown>, number, string][] = [
        [toEmployee(free, receiver), 409, 'ASSET_NOT_HELD'],
        [toEmployee(assetId, holder), 400, 'SAME_HOLDER'],
        [toEmployee(assetId, gone), 409, 'EMPLOYEE_INACTIVE'],
        [toEmployee(assetId, homeless), 409, 'NO_APPROVER'],
        [
          { ...base, assetId, kind: 'department', toDepartmentId: hrDepartment },
          409,
          'TRANSFER_FOLLOWS_HOLDER',
        ],
        [
          { ...base, assetId: free, kind: 'department', toDepartmentId: itDepartment },
          400,
          'SAME_DEPARTMENT',
        ],
        [
          { ...base, assetId: free, kind: 'department', toDepartmentId: closed.id },
          400,
          'INVALID_DEPARTMENT',
        ],
        [
          { ...base, assetId: free, kind: 'location', toLocationId: headOffice },
          400,
          'SAME_LOCATION',
        ],
        [
          { ...base, assetId: free, kind: 'location', toLocationId: shut.id },
          400,
          'INVALID_LOCATION',
        ],
      ];
      for (const [body, status, code] of cases) {
        const response = await send(body);
        expect({ code, status: response.status, body: response.body as unknown }).toMatchObject({
          status,
          body: { code },
        });
      }
      expect(await testApp.prisma.assetTransfer.count()).toBe(0);
    });

    it('refuses unknown targets, mismatched kinds and bad dates (TRF-I06)', async () => {
      const { assetId } = await held();
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      const send = (changes: Record<string, unknown>) =>
        manager.agent.post(PATH).send(toEmployee(assetId, receiver, changes));

      const cases: [Record<string, unknown>, string][] = [
        [{ assetId: UNKNOWN }, 'INVALID_ASSET'],
        [{ toEmployeeId: UNKNOWN }, 'INVALID_EMPLOYEE'],
        [
          { kind: 'department', toEmployeeId: undefined, toDepartmentId: UNKNOWN },
          'INVALID_DEPARTMENT',
        ],
        [{ kind: 'location', toEmployeeId: undefined, toLocationId: UNKNOWN }, 'INVALID_LOCATION'],
        [{ toLocationId: branch }, 'INVALID_TRANSFER_TARGET'],
        [{ kind: 'department' }, 'INVALID_TRANSFER_TARGET'],
        [{ kind: 'vehicle' }, 'VALIDATION_FAILED'],
        [{ transferDate: tomorrow }, 'INVALID_TRANSFER_DATE'],
        [{ transferDate: yesterday }, 'INVALID_TRANSFER_DATE'],
        [{ transferDate: '2026-02-30' }, 'VALIDATION_FAILED'],
        [{ reason: '   ' }, 'VALIDATION_FAILED'],
        [{ reason: undefined }, 'VALIDATION_FAILED'],
        [{ reason: 'x'.repeat(501) }, 'VALIDATION_FAILED'],
      ];
      for (const [changes, code] of cases) {
        const response = await send(changes);
        expect({ code, status: response.status, body: response.body as unknown }).toMatchObject({
          status: 400,
          body: { code },
        });
      }
    });

    it('allows one open transfer per asset and blocks returns meanwhile (TRF-I07)', async () => {
      const { assetId, assignmentId } = await held();
      await transfer(assetId);
      const other = await caller('other@example.test', 'employee', itDepartment);

      const second = await manager.agent.post(PATH).send(toEmployee(assetId, other));
      const location = await manager.agent.post(PATH).send({
        assetId,
        kind: 'location',
        toLocationId: branch,
        transferDate: today(),
        reason: 'Synthetic',
      });
      const returned = await manager.agent
        .post('/api/v1/returns')
        .send({ assignmentId, returnedOn: today(), condition: 'good' });

      expect(second.status).toBe(409);
      expect(second.body).toMatchObject({ code: 'TRANSFER_PENDING' });
      expect(location.status).toBe(409);
      expect(location.body).toMatchObject({ code: 'TRANSFER_PENDING' });
      expect(returned.status).toBe(409);
      expect(returned.body).toMatchObject({ code: 'TRANSFER_PENDING' });
    });

    it('refuses fields the client may not set (TRF-I11)', async () => {
      const { assetId } = await held();

      for (const extra of [
        { status: 'completed' },
        { requestedById: UNKNOWN },
        { completedAt: new Date().toISOString() },
        { fromEmployeeId: UNKNOWN },
      ]) {
        const response = await manager.agent
          .post(PATH)
          .send({ ...toEmployee(assetId, receiver), ...extra });
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      }
    });
  });

  describe('concurrency and transactions', () => {
    it('lets only one of two simultaneous acknowledgements win (TRF-I08, T91)', async () => {
      const { assetId } = await held();
      const pending = await transfer(assetId);

      const results = await Promise.all([
        receiver.agent.post(`${PATH}/${pending.id}/acknowledge`),
        receiver.agent.post(`${PATH}/${pending.id}/acknowledge`),
      ]);

      expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
      expect(await testApp.prisma.assetAssignment.count({ where: { status: 'ACTIVE' } })).toBe(1);
    });

    it('lets acknowledgement and cancellation race with one winner', async () => {
      const { assetId } = await held();
      const pending = await transfer(assetId);

      const results = await Promise.all([
        receiver.agent.post(`${PATH}/${pending.id}/acknowledge`),
        manager.agent.post(`${PATH}/${pending.id}/cancel`).send({ reason: 'Race' }),
      ]);

      expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
      expect(await testApp.prisma.assetAssignment.count({ where: { status: 'ACTIVE' } })).toBe(1);
    });

    it('lets only one of two simultaneous transfer requests win', async () => {
      const { assetId } = await held();
      const other = await caller('other@example.test', 'employee', itDepartment);

      const results = await Promise.all([
        manager.agent.post(PATH).send(toEmployee(assetId, receiver)),
        admin.post(PATH).send(toEmployee(assetId, other)),
      ]);

      expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
      expect(await testApp.prisma.assetTransfer.count()).toBe(1);
    });

    it('rolls the whole hand-over back when the audit write fails (TRF-I09)', async () => {
      const { assetId, assignmentId } = await held();
      const pending = await transfer(assetId);
      const record = jest
        .spyOn(AuditService.prototype, 'record')
        .mockRejectedValueOnce(new Error('synthetic audit failure'));

      const response = await receiver.agent.post(`${PATH}/${pending.id}/acknowledge`);
      record.mockRestore();

      expect(response.status).toBe(500);
      expect(await assignmentStatus(assignmentId)).toBe('ACTIVE');
      expect(await testApp.prisma.assetAssignment.count()).toBe(1);
      const stored = await testApp.prisma.assetTransfer.findUniqueOrThrow({
        where: { id: pending.id },
      });
      expect(stored.status).toBe('PENDING_ACKNOWLEDGEMENT');
      expect(
        await testApp.prisma.assetLifecycleEvent.count({
          where: { assetId, reason: { startsWith: 'Transferred' } },
        }),
      ).toBe(0);
    });
  });

  describe('reading', () => {
    it('lists with filters and paging, and gives employees their own (TRF-I10)', async () => {
      const first = await transfer((await held()).assetId);
      const free = await asset({ locationId: headOffice });
      await manager.agent.post(PATH).send({
        assetId: free,
        kind: 'location',
        toLocationId: branch,
        transferDate: today(),
        reason: 'Synthetic',
      });

      const all = (await manager.agent.get(PATH)).body as TransferList;
      const byKind = (await manager.agent.get(`${PATH}?kind=location`)).body as TransferList;
      const byStatus = (await manager.agent.get(`${PATH}?status=pending_acknowledgement`))
        .body as TransferList;
      const byAsset = (await manager.agent.get(`${PATH}?assetId=${free}`)).body as TransferList;
      const byEmployee = (
        await manager.agent.get(`${PATH}?employeeId=${holder.employeeId ?? UNKNOWN}`)
      ).body as TransferList;
      const paged = await manager.agent.get(`${PATH}?page=2&pageSize=1`);
      const mine = (await receiver.agent.get('/api/v1/me/transfers')).body as TransferList;

      expect(all.totalItems).toBe(2);
      expect(byKind.items.map((item) => item.kind)).toEqual(['location']);
      expect(byStatus.items.map((item) => item.id)).toEqual([first.id]);
      expect(byAsset.totalItems).toBe(1);
      expect(byEmployee.items.map((item) => item.id)).toEqual([first.id]);
      expect(paged.body).toMatchObject({ page: 2, pageSize: 1, totalItems: 2 });
      expect(mine.items.map((item) => item.id)).toEqual([first.id]);
      expect((await manager.agent.get(`${PATH}/${UNKNOWN}`)).status).toBe(404);
      expect((await manager.agent.get(`${PATH}/not-a-uuid`)).status).toBe(400);
      expect((await manager.agent.get(`${PATH}?status=done`)).status).toBe(400);
    });

    it('answers 404 for an unknown transfer on every step', async () => {
      const hrManager = await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      for (const [agent, step, body] of [
        [hrManager.agent, 'approve', {}],
        [hrManager.agent, 'reject', { reason: 'x' }],
        [receiver.agent, 'acknowledge', undefined],
        [manager.agent, 'cancel', { reason: 'x' }],
      ] as const) {
        const response = await agent.post(`${PATH}/${UNKNOWN}/${step}`).send(body);
        expect({ step, status: response.status }).toEqual({ step, status: 404 });
      }
    });
  });

  describe('security', () => {
    it.each(ROLE_CODES)('%s calling every transfer endpoint (TRF-S01)', async (role) => {
      const who = await caller(`${role}-x@example.test`, role, itDepartment);
      const hrEmployee = await caller('hr@example.test', 'employee', hrDepartment);
      // An HR manager makes the transfer into HR approvable at all (CC-01).
      await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      const approvalAsset = await held();
      const cancelAsset = await held();
      const { assetId } = await held();
      await approvalOn();
      const forApproval = await transfer(approvalAsset.assetId, hrEmployee);
      const forCancel = await transfer(cancelAsset.assetId);

      const list = await who.agent.get(PATH);
      const create = await who.agent.post(PATH).send(toEmployee(assetId, receiver));
      const approve = await who.agent.post(`${PATH}/${forApproval.id}/approve`).send({});
      const acknowledge = await who.agent.post(`${PATH}/${forCancel.id}/acknowledge`);
      const cancel = await who.agent
        .post(`${PATH}/${forCancel.id}/cancel`)
        .send({ reason: 'Synthetic' });
      const mine = await who.agent.get('/api/v1/me/transfers');

      const reads = ['super_admin', 'asset_manager', 'it_support', 'department_manager'];
      const manages = ['super_admin', 'asset_manager'];
      const approves = ['super_admin', 'department_manager'];
      expect(list.status).toBe(reads.includes(role) ? 200 : 403);
      expect(create.status).toBe(manages.includes(role) ? 201 : 403);
      // Approvers outside the receiving department (HR) are told nothing exists.
      expect(approve.status).toBe(approves.includes(role) ? 404 : 403);
      // Every role may acknowledge, but only a transfer to itself: this one is the receiver's.
      expect(acknowledge.status).toBe(404);
      expect(cancel.status).toBe(manages.includes(role) ? 200 : 403);
      expect(mine.status).toBe(200);
    });

    it('refuses anonymous, pending-password and deactivated callers (TRF-S02)', async () => {
      const { assetId } = await held();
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
      expect((await pendingPassword.post(PATH).send(toEmployee(assetId, receiver))).status).toBe(
        403,
      );
      expect((await gone.agent.post(PATH).send(toEmployee(assetId, receiver))).status).toBe(401);
    });

    it('refuses transferring to oneself and approving a transfer to oneself (TRF-S03, SOD-1, SOD-2)', async () => {
      const hrManager = await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      // A second HR manager makes the transfer approvable at all (CC-01); only they may approve it.
      await caller('dm-hr2@example.test', 'department_manager', hrDepartment);
      const { assetId } = await held();
      await approvalOn();

      const self = await manager.agent.post(PATH).send(toEmployee(assetId, manager));
      const toManager = await transfer(assetId, hrManager, admin);
      const selfApproval = await hrManager.agent.post(`${PATH}/${toManager.id}/approve`).send({});

      expect(self.status).toBe(403);
      expect(self.body).toMatchObject({ code: 'SELF_TRANSFER' });
      expect(toManager.status).toBe('pending_approval');
      expect(selfApproval.status).toBe(403);
      expect(selfApproval.body).toMatchObject({ code: 'SELF_APPROVAL' });
    });

    it('lets only the receiver acknowledge, and logs the rest (TRF-S04, T92)', async () => {
      const pending = await transfer((await held()).assetId);
      const unlinked = await caller('unlinked@example.test', 'employee', undefined);
      const warn = jest.spyOn(Logger.prototype, 'warn');

      const byHolder = await holder.agent.post(`${PATH}/${pending.id}/acknowledge`);
      const byUnlinked = await unlinked.agent.post(`${PATH}/${pending.id}/acknowledge`);

      expect(byHolder.status).toBe(404);
      expect(byUnlinked.status).toBe(403);
      expect((await unlinked.agent.get('/api/v1/me/transfers')).status).toBe(403);
      const logged = warn.mock.calls.map((call) => JSON.stringify(call));
      expect(
        logged.some((line) => line.includes('authz.denied') && line.includes(pending.id)),
      ).toBe(true);
      warn.mockRestore();
    });

    it("limits a Department Manager to its department's transfers (TRF-S05, T93)", async () => {
      const itManager = await caller('dm-it@example.test', 'department_manager', itDepartment);
      const hrOne = await caller('hr1@example.test', 'employee', hrDepartment);
      const hrTwo = await caller('hr2@example.test', 'employee', hrDepartment);
      const inside = await transfer((await held()).assetId);
      const outside = await transfer((await held(hrOne)).assetId, hrTwo);

      const list = (await itManager.agent.get(PATH)).body as TransferList;

      expect(list.items.map((item) => item.id)).toEqual([inside.id]);
      expect((await itManager.agent.get(`${PATH}/${inside.id}`)).status).toBe(200);
      expect((await itManager.agent.get(`${PATH}/${outside.id}`)).status).toBe(404);
    });

    it('shows an employee only transfers they send or receive (TRF-S06)', async () => {
      const stranger = await caller('stranger@example.test', 'employee', itDepartment);
      const pending = await transfer((await held()).assetId);

      expect((await holder.agent.get(`${PATH}/${pending.id}`)).status).toBe(200);
      expect((await receiver.agent.get(`${PATH}/${pending.id}`)).status).toBe(200);
      expect((await stranger.agent.get(`${PATH}/${pending.id}`)).status).toBe(404);
      expect(
        ((await stranger.agent.get('/api/v1/me/transfers')).body as TransferList).items,
      ).toEqual([]);
      const sent = (await holder.agent.get('/api/v1/me/transfers')).body as TransferList;
      expect(sent.items.map((item) => item.id)).toEqual([pending.id]);
    });

    it('refuses state changes from a foreign origin (TRF-S07)', async () => {
      const { assetId } = await held();

      const response = await manager.agent
        .post(PATH)
        .set('Origin', 'https://evil.example')
        .send(toEmployee(assetId, receiver));

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'ORIGIN_NOT_ALLOWED' });
      expect(WEB_ORIGIN).not.toBe('https://evil.example');
    });

    it('keeps the reasons out of the audit rows (TRF-S08, T96)', async () => {
      const hrManager = await caller('dm-hr@example.test', 'department_manager', hrDepartment);
      const hrEmployee = await caller('hr@example.test', 'employee', hrDepartment);
      const first = await held();
      const second = await held();
      await approvalOn();
      const rejected = (
        await manager.agent
          .post(PATH)
          .send(toEmployee(first.assetId, hrEmployee, { reason: 'SECRET-REASON' }))
      ).body as Transfer;
      await hrManager.agent
        .post(`${PATH}/${rejected.id}/reject`)
        .send({ reason: 'SECRET-DECISION' });
      const cancelled = await transfer(second.assetId);
      await manager.agent.post(`${PATH}/${cancelled.id}/cancel`).send({ reason: 'SECRET-CANCEL' });

      const rows = await testApp.prisma.auditLog.findMany({
        where: { action: { startsWith: 'transfer.' } },
      });

      expect(rows).toHaveLength(4);
      expect(JSON.stringify(rows)).not.toMatch(/SECRET-/);
    });
  });
});
