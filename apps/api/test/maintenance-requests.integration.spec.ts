import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { todayInTimeZone } from '../src/assignments/assignment-rules';
import { FILE_SCANNER } from '../src/assets/documents/file-scanner';
import type { FileScanner, ScanVerdict } from '../src/assets/documents/file-scanner';
import { AuditService } from '../src/audit/audit.service';
import { samplePdf } from './support/sample-files';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];
const PATH = '/api/v1/maintenance-requests';
const MINE = '/api/v1/me/maintenance-requests';
const ASSETS = '/api/v1/assets';
const ASSIGNMENTS = '/api/v1/assignments';
const RETURNS = '/api/v1/returns';
const TRANSFERS = '/api/v1/transfers';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

interface Ticket {
  id: string;
  asset: { id: string; assetTag: string; name: string; status: string };
  issueDescription: string;
  priority: string;
  status: string;
  assignedTo: { id: string; email: string } | null;
  serviceProvider: string | null;
  repairCost: string | null;
  startDate: string | null;
  completionDate: string | null;
  priorAssetStatus: string | null;
  resolutionNotes: string | null;
  cancelReason: string | null;
  raisedBy: { id: string; email: string };
  createdAt: string;
  updatedAt: string;
}

interface TicketList {
  items: Ticket[];
  totalItems: number;
}

interface HistoryEvent {
  fromStatus: string | null;
  toStatus: string;
  note: string | null;
  actor: string | null;
  createdAt: string;
}

interface Caller {
  agent: TestAgent;
  userId: string;
  employeeId: string | undefined;
}

/** Stands in for the scanner Security will choose (SEC-12); test-only. */
class FakeScanner implements FileScanner {
  verdict: ScanVerdict = 'unavailable';

  scan(): Promise<ScanVerdict> {
    return Promise.resolve(this.verdict);
  }
}

describe('maintenance request endpoints', () => {
  let testApp: TestApp;
  let uploadDir: string;
  const scanner = new FakeScanner();
  let admin: TestAgent;
  let manager: Caller;
  let tech: Caller;
  let holder: Caller;
  let itDepartment: string;
  let hrDepartment: string;
  let headOffice: string;
  let branch: string;
  let monitorCategory: string;
  const today = (): string => todayInTimeZone('UTC', new Date());

  beforeAll(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), 'itam-maintenance-'));
    testApp = await createTestApp({ uploadDir }, (builder) =>
      builder.overrideProvider(FILE_SCANNER).useValue(scanner),
    );
  });

  beforeEach(async () => {
    scanner.verdict = 'unavailable';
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
    tech = await caller('tech@example.test', 'it_support', itDepartment);
    holder = await caller('holder@example.test', 'employee', itDepartment);
  });

  afterAll(async () => {
    await testApp.app.close();
    await rm(uploadDir, { recursive: true, force: true });
  });

  /** A user with one role and, unless departmentId is undefined, a linked employee record. */
  async function caller(
    email: string,
    role: string,
    departmentId: string | undefined,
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
    return { agent: await signIn(testApp.server, email), userId: user.id, employeeId };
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

  function raise(by: TestAgent, assetId: string, changes: Record<string, unknown> = {}) {
    return by.post(PATH).send({
      assetId,
      issueDescription: 'Screen flickers',
      priority: 'high',
      ...changes,
    });
  }

  async function raised(assetId: string, by: TestAgent = manager.agent): Promise<Ticket> {
    const response = await raise(by, assetId);
    expect(response.status).toBe(201);
    return response.body as Ticket;
  }

  async function act(
    by: TestAgent,
    id: string,
    action: string,
    body: Record<string, unknown> = {},
  ): Promise<Ticket> {
    const response = await by.post(`${PATH}/${id}/${action}`).send(body);
    expect([response.status, response.body]).toEqual([200, expect.anything()]);
    return response.body as Ticket;
  }

  /** A ticket assigned to the technician and started. */
  async function started(assetId: string): Promise<Ticket> {
    const ticket = await raised(assetId);
    await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });
    return act(tech.agent, ticket.id, 'start');
  }

  function completion(changes: Record<string, unknown> = {}) {
    return { completionDate: today(), resolutionNotes: 'Replaced the cable', ...changes };
  }

  async function assetStatus(id: string): Promise<string> {
    return (await testApp.prisma.asset.findUniqueOrThrow({ where: { id } })).status;
  }

  async function auditCount(action: string): Promise<number> {
    return testApp.prisma.auditLog.count({ where: { action } });
  }

  /** Returns the asset and inspects it into Maintenance (M5), as MNT-2 starts from. */
  async function inMaintenanceFromInspection(): Promise<string> {
    const { assetId, assignmentId } = await held();
    const returned = await manager.agent
      .post(RETURNS)
      .send({ assignmentId, returnedOn: today(), condition: 'damaged' });
    expect(returned.status).toBe(201);
    const inspected = await admin
      .post(`${RETURNS}/${(returned.body as { id: string }).id}/inspect`)
      .send({ outcome: 'maintenance', condition: 'damaged' });
    expect(inspected.status).toBe(200);
    expect(await assetStatus(assetId)).toBe('MAINTENANCE');
    return assetId;
  }

  describe('raising and working a request', () => {
    it('lets an employee raise a request for an asset they hold (MNR-A01)', async () => {
      const { assetId } = await held();

      const response = await raise(holder.agent, assetId);

      expect(response.status).toBe(201);
      const ticket = response.body as Ticket;
      expect(ticket).toMatchObject({
        status: 'open',
        priority: 'high',
        issueDescription: 'Screen flickers',
        assignedTo: null,
        raisedBy: { email: 'holder@example.test' },
        asset: { id: assetId, status: 'assigned' },
      });
      expect(
        await testApp.prisma.assetMaintenanceEvent.count({ where: { requestId: ticket.id } }),
      ).toBe(1);
      expect(await auditCount('maintenance.create')).toBe(1);
    });

    it('runs the full workflow and keeps the assignment open (MNR-A02, FUN-18)', async () => {
      const { assetId, assignmentId } = await held();
      const ticket = await raised(assetId, holder.agent);

      const assigned = await act(manager.agent, ticket.id, 'assign', {
        technicianId: tech.userId,
      });
      expect(assigned).toMatchObject({ status: 'assigned', assignedTo: { id: tech.userId } });

      const working = await act(tech.agent, ticket.id, 'start');
      expect(working).toMatchObject({
        status: 'in_progress',
        startDate: today(),
        priorAssetStatus: 'assigned',
      });
      expect(await assetStatus(assetId)).toBe('MAINTENANCE');
      const assignment = await testApp.prisma.assetAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
      });
      expect(assignment.status).toBe('ACTIVE');

      expect(
        (await act(tech.agent, ticket.id, 'pause', { note: 'Waiting for a cable' })).status,
      ).toBe('pending_parts');
      expect((await act(tech.agent, ticket.id, 'resume')).status).toBe('in_progress');
      const done = await act(
        tech.agent,
        ticket.id,
        'complete',
        completion({ repairCost: '120.50', serviceProvider: 'Synthetic Repairs' }),
      );

      expect(done).toMatchObject({
        status: 'completed',
        completionDate: today(),
        resolutionNotes: 'Replaced the cable',
        repairCost: '120.50',
        serviceProvider: 'Synthetic Repairs',
      });
      expect(await assetStatus(assetId)).toBe('ASSIGNED');
      const lifecycle = await testApp.prisma.assetLifecycleEvent.findMany({
        where: { assetId, OR: [{ toStatus: 'MAINTENANCE' }, { fromStatus: 'MAINTENANCE' }] },
      });
      expect(lifecycle).toHaveLength(2);
      for (const action of ['assign', 'start', 'pause', 'resume', 'complete']) {
        expect(await auditCount(`maintenance.${action}`)).toBe(1);
      }
      const history = (await manager.agent.get(`${PATH}/${ticket.id}/history`))
        .body as HistoryEvent[];
      expect(history.map((event) => event.toStatus)).toEqual([
        'completed',
        'in_progress',
        'pending_parts',
        'in_progress',
        'assigned',
        'open',
      ]);
      expect(history[2]?.note).toBe('Waiting for a cable');
    });

    it('takes an available asset into repair and back, and restores it on cancel (MNR-A03)', async () => {
      const first = await asset();
      const done = await started(first);
      expect(await assetStatus(first)).toBe('MAINTENANCE');
      await act(tech.agent, done.id, 'complete', completion());
      expect(await assetStatus(first)).toBe('AVAILABLE');

      const second = await asset();
      const cancelled = await started(second);
      const result = await act(manager.agent, cancelled.id, 'cancel', { reason: 'Not needed' });
      expect(result).toMatchObject({ status: 'cancelled', cancelReason: 'Not needed' });
      expect(await assetStatus(second)).toBe('AVAILABLE');
    });

    it('repairs an asset sent to Maintenance by inspection, and leaves it there on cancel (MNR-A04, MNT-2)', async () => {
      const repaired = await inMaintenanceFromInspection();
      const ticket = await started(repaired);
      expect(ticket.priorAssetStatus).toBe('maintenance');
      await act(tech.agent, ticket.id, 'complete', completion());
      expect(await assetStatus(repaired)).toBe('AVAILABLE');

      const abandoned = await inMaintenanceFromInspection();
      const other = await started(abandoned);
      await act(manager.agent, other.id, 'cancel', { reason: 'Beyond repair' });
      expect(await assetStatus(abandoned)).toBe('MAINTENANCE');
      const lifecycle = await testApp.prisma.assetLifecycleEvent.count({
        where: { assetId: abandoned, reason: { contains: 'maintenance request' } },
      });
      expect(lifecycle).toBe(0);
    });

    it('restores Available when the assignment ended during the repair (MNR-A05, MNT-2)', async () => {
      const { assetId, assignmentId } = await held();
      const ticket = await started(assetId);
      // Only possible through the database: the API refuses a return during repair (MNT-3).
      await testApp.prisma.assetAssignment.update({
        where: { id: assignmentId },
        data: { status: 'RETURNED' },
      });

      await act(tech.agent, ticket.id, 'complete', completion());

      expect(await assetStatus(assetId)).toBe('AVAILABLE');
    });

    it('saves the condition with the completion, in the same transaction (MNR-A09)', async () => {
      const assetId = await asset();
      const ticket = await started(assetId);

      const missingNotes = await tech.agent
        .post(`${PATH}/${ticket.id}/complete`)
        .send({ completionDate: today() });
      const future = await tech.agent
        .post(`${PATH}/${ticket.id}/complete`)
        .send(completion({ completionDate: '2999-01-01' }));
      const early = await tech.agent
        .post(`${PATH}/${ticket.id}/complete`)
        .send(completion({ completionDate: '2000-01-01' }));
      await act(tech.agent, ticket.id, 'complete', completion({ condition: 'fair' }));

      expect(missingNotes.status).toBe(400);
      expect(future.status).toBe(400);
      expect(early.body).toMatchObject({ code: 'INVALID_COMPLETION_DATE' });
      const stored = await testApp.prisma.asset.findUniqueOrThrow({ where: { id: assetId } });
      expect(stored.condition).toBe('FAIR');
    });

    it('edits details with an expected version, and refuses a stale copy (MNR-A10)', async () => {
      const ticket = await raised(await asset());

      const saved = await manager.agent.patch(`${PATH}/${ticket.id}`).send({
        priority: 'critical',
        serviceProvider: 'Synthetic Repairs',
        repairCost: '50.00',
        expectedUpdatedAt: ticket.updatedAt,
      });
      const stale = await manager.agent.patch(`${PATH}/${ticket.id}`).send({
        priority: 'low',
        serviceProvider: null,
        repairCost: null,
        expectedUpdatedAt: ticket.updatedAt,
      });

      expect(saved.status).toBe(200);
      expect(saved.body).toMatchObject({
        priority: 'critical',
        serviceProvider: 'Synthetic Repairs',
        repairCost: '50.00',
      });
      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect(await auditCount('maintenance.update')).toBe(1);
    });

    it('assigns only active technicians, and reassigns without changing the status (MNR-A11)', async () => {
      const ticket = await raised(await asset());
      const inactive = await caller('old-tech@example.test', 'it_support', undefined);
      await testApp.prisma.user.update({
        where: { id: inactive.userId },
        data: { isActive: false },
      });
      const second = await caller('tech2@example.test', 'it_support', itDepartment);

      const toEmployee = await manager.agent
        .post(`${PATH}/${ticket.id}/assign`)
        .send({ technicianId: holder.userId });
      const toInactive = await manager.agent
        .post(`${PATH}/${ticket.id}/assign`)
        .send({ technicianId: inactive.userId });
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });
      await act(tech.agent, ticket.id, 'start');
      const moved = await act(manager.agent, ticket.id, 'assign', { technicianId: second.userId });

      expect(toEmployee.body).toMatchObject({ code: 'INVALID_TECHNICIAN' });
      expect(toInactive.body).toMatchObject({ code: 'INVALID_TECHNICIAN' });
      expect(toEmployee.status).toBe(400);
      expect(moved).toMatchObject({ status: 'in_progress', assignedTo: { id: second.userId } });
      expect(
        await testApp.prisma.assetMaintenanceEvent.count({ where: { requestId: ticket.id } }),
      ).toBe(4);
    });

    it('lets managers cancel any open request and requesters only while Open (MNR-A12)', async () => {
      const { assetId } = await held();
      const ticket = await raised(assetId, holder.agent);
      const noReason = await holder.agent.post(`${PATH}/${ticket.id}/cancel`).send({});
      await act(holder.agent, ticket.id, 'cancel', { reason: 'Fixed itself' });

      const second = await raised(assetId, holder.agent);
      await act(manager.agent, second.id, 'assign', { technicianId: tech.userId });
      const byRequester = await holder.agent
        .post(`${PATH}/${second.id}/cancel`)
        .send({ reason: 'Too late' });
      await act(manager.agent, second.id, 'cancel', { reason: 'Duplicate' });
      const again = await manager.agent
        .post(`${PATH}/${second.id}/cancel`)
        .send({ reason: 'Again' });

      expect(noReason.status).toBe(400);
      expect(byRequester.status).toBe(404);
      expect(again.body).toMatchObject({ code: 'INVALID_MAINTENANCE_STATE' });
      expect(await auditCount('maintenance.cancel')).toBe(2);
    });
  });

  describe('refusals', () => {
    it('refuses assets that cannot be serviced (MNR-A06)', async () => {
      const lost = await asset();
      const lostRow = (await manager.agent.get(`${ASSETS}/${lost}`)).body as { updatedAt: string };
      const marked = await manager.agent
        .patch(`${ASSETS}/${lost}/status`)
        .send({ status: 'lost', reason: 'Missing', expectedUpdatedAt: lostRow.updatedAt });
      expect(marked.status).toBe(200);
      const reserved = await asset();
      await manager.agent.post(ASSIGNMENTS).send({
        assetId: reserved,
        employeeId: holder.employeeId,
        allocatedOn: today(),
        condition: 'good',
      });

      const forLost = await raise(manager.agent, lost);
      const forReserved = await raise(manager.agent, reserved);

      expect(forLost.status).toBe(409);
      expect(forLost.body).toMatchObject({ code: 'ASSET_NOT_SERVICEABLE' });
      expect(forReserved.body).toMatchObject({ code: 'ASSET_NOT_SERVICEABLE' });
    });

    it('allows one open request per asset, also under concurrency (MNR-A07, MNT-4)', async () => {
      const assetId = await asset();
      await raised(assetId);
      const duplicate = await raise(manager.agent, assetId);
      expect(duplicate.status).toBe(409);
      expect(duplicate.body).toMatchObject({ code: 'MAINTENANCE_OPEN' });

      const other = await asset();
      const results = await Promise.all([raise(manager.agent, other), raise(admin, other)]);
      expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
      expect(
        await testApp.prisma.assetMaintenanceRequest.count({ where: { assetId: other } }),
      ).toBe(1);
    });

    it('refuses jumps the workflow does not allow (MNR-A08)', async () => {
      const ticket = await raised(await asset());

      const startOpen = await tech.agent.post(`${PATH}/${ticket.id}/start`).send({});
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });
      const completeAssigned = await tech.agent
        .post(`${PATH}/${ticket.id}/complete`)
        .send(completion());
      await act(tech.agent, ticket.id, 'start');
      const resumeWorking = await tech.agent.post(`${PATH}/${ticket.id}/resume`).send({});
      await act(tech.agent, ticket.id, 'complete', completion());
      const pauseDone = await tech.agent.post(`${PATH}/${ticket.id}/pause`).send({});

      for (const response of [completeAssigned, resumeWorking, pauseDone]) {
        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ code: 'INVALID_MAINTENANCE_STATE' });
      }
      // Not yet assigned: the technician has no claim on the ticket at all.
      expect(startOpen.status).toBe(404);
    });

    it('answers 404 for unknown ids and 400 for malformed ones (MNR-A20)', async () => {
      expect((await manager.agent.get(`${PATH}/${UNKNOWN}`)).status).toBe(404);
      expect((await manager.agent.get(`${PATH}/not-a-uuid`)).status).toBe(400);
      expect((await manager.agent.post(`${PATH}/${UNKNOWN}/start`).send({})).status).toBe(404);
      expect((await raise(manager.agent, UNKNOWN)).status).toBe(404);
    });

    it('validates the body (MNR-S06, MNR-S09)', async () => {
      const assetId = await asset();
      const cases = [
        { issueDescription: '' },
        { issueDescription: 'x'.repeat(2001) },
        { priority: 'urgent' },
        { status: 'completed' },
        { raisedById: UNKNOWN },
        { assignedToId: tech.userId },
        { startDate: today() },
      ];
      for (const changes of cases) {
        expect((await raise(manager.agent, assetId, changes)).status).toBe(400);
      }
      const ticket = await raised(assetId);
      for (const repairCost of ['-1', '1.234', 'abc']) {
        const response = await manager.agent.patch(`${PATH}/${ticket.id}`).send({
          priority: 'low',
          serviceProvider: null,
          repairCost,
          expectedUpdatedAt: ticket.updatedAt,
        });
        expect(response.status).toBe(400);
      }
    });
  });

  describe('protecting the asset status across workflows (MNT-3)', () => {
    it('refuses a return during repair, and allows it after completion (MNR-A16)', async () => {
      const { assetId, assignmentId } = await held();
      const ticket = await started(assetId);
      const body = { assignmentId, returnedOn: today(), condition: 'fair' };

      const during = await manager.agent.post(RETURNS).send(body);
      await act(tech.agent, ticket.id, 'complete', completion());
      const after = await manager.agent.post(RETURNS).send(body);

      expect(during.status).toBe(409);
      expect(during.body).toMatchObject({ code: 'MAINTENANCE_IN_PROGRESS' });
      expect(after.status).toBe(201);
    });

    it('refuses employee transfers during repair, also one requested before (MNR-A17)', async () => {
      const receiver = await caller('receiver@example.test', 'employee', itDepartment);
      const transferBody = (assetId: string) => ({
        assetId,
        kind: 'employee',
        toEmployeeId: receiver.employeeId,
        transferDate: today(),
        reason: 'Synthetic reason',
      });
      const first = await held();
      const firstTicket = await started(first.assetId);
      const during = await manager.agent.post(TRANSFERS).send(transferBody(first.assetId));
      expect(during.status).toBe(409);
      expect(during.body).toMatchObject({ code: 'MAINTENANCE_IN_PROGRESS' });
      await act(tech.agent, firstTicket.id, 'complete', completion());

      const second = await held();
      const before = await manager.agent.post(TRANSFERS).send(transferBody(second.assetId));
      expect(before.status).toBe(201);
      const secondTicket = await started(second.assetId);
      const transferId = (before.body as { id: string }).id;
      const acknowledged = await receiver.agent.post(`${TRANSFERS}/${transferId}/acknowledge`);
      expect(acknowledged.status).toBe(409);
      expect(acknowledged.body).toMatchObject({ code: 'MAINTENANCE_IN_PROGRESS' });
      expect(await assetStatus(second.assetId)).toBe('MAINTENANCE');

      await act(tech.agent, secondTicket.id, 'complete', completion());
      expect((await receiver.agent.post(`${TRANSFERS}/${transferId}/acknowledge`)).status).toBe(
        200,
      );
    });

    it('lets a location transfer go ahead and keeps the Maintenance status (MNR-A18)', async () => {
      const assetId = await asset({ locationId: headOffice });
      await started(assetId);

      const moved = await manager.agent.post(TRANSFERS).send({
        assetId,
        kind: 'location',
        toLocationId: branch,
        transferDate: today(),
        reason: 'To the repair bench',
      });

      expect(moved.status).toBe(201);
      expect(await assetStatus(assetId)).toBe('MAINTENANCE');
    });

    it('never lets a start and a return both succeed (MNR-A19)', async () => {
      const { assetId, assignmentId } = await held();
      const ticket = await raised(assetId);
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });

      const [start, returned] = await Promise.all([
        tech.agent.post(`${PATH}/${ticket.id}/start`).send({}),
        manager.agent.post(RETURNS).send({ assignmentId, returnedOn: today(), condition: 'fair' }),
      ]);

      const statuses = [start.status, returned.status];
      expect(statuses.filter((status) => status === 200 || status === 201)).toHaveLength(1);
      const finalStatus = await assetStatus(assetId);
      expect(finalStatus).toBe(start.status === 200 ? 'MAINTENANCE' : 'PENDING_INSPECTION');
    });

    it('keeps the asset consistent when a start races a transfer acknowledgement (MNR-A19)', async () => {
      const receiver = await caller('receiver@example.test', 'employee', itDepartment);
      const { assetId } = await held();
      const transfer = await manager.agent.post(TRANSFERS).send({
        assetId,
        kind: 'employee',
        toEmployeeId: receiver.employeeId,
        transferDate: today(),
        reason: 'Synthetic reason',
      });
      const ticket = await raised(assetId);
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });

      const [start, acknowledged] = await Promise.all([
        tech.agent.post(`${PATH}/${ticket.id}/start`).send({}),
        receiver.agent.post(`${TRANSFERS}/${(transfer.body as { id: string }).id}/acknowledge`),
      ]);

      // An acknowledgement that lands first is a normal hand-over; one during repair is refused.
      expect(
        [start.status, acknowledged.status].filter((status) => status === 200).length,
      ).toBeGreaterThan(0);
      if (acknowledged.status !== 200) {
        const { code } = acknowledged.body as { code: string };
        expect(['MAINTENANCE_IN_PROGRESS', 'CONFLICT', 'INVALID_TRANSFER_STATE']).toContain(code);
      }
      expect(await assetStatus(assetId)).toBe(start.status === 200 ? 'MAINTENANCE' : 'ASSIGNED');
      expect(
        await testApp.prisma.assetAssignment.count({ where: { assetId, status: 'ACTIVE' } }),
      ).toBe(1);
    });

    it('rolls the start back when the audit write fails (MNR-U08)', async () => {
      const assetId = await asset();
      const ticket = await raised(assetId);
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });
      const record = jest
        .spyOn(AuditService.prototype, 'record')
        .mockRejectedValueOnce(new Error('synthetic audit failure'));

      const response = await tech.agent.post(`${PATH}/${ticket.id}/start`).send({});
      record.mockRestore();

      expect(response.status).toBe(500);
      expect(await assetStatus(assetId)).toBe('AVAILABLE');
      const stored = await testApp.prisma.assetMaintenanceRequest.findUniqueOrThrow({
        where: { id: ticket.id },
      });
      expect(stored.status).toBe('ASSIGNED');
      expect(
        await testApp.prisma.assetMaintenanceEvent.count({ where: { requestId: ticket.id } }),
      ).toBe(2);
      expect(
        await testApp.prisma.assetLifecycleEvent.count({
          where: { assetId, toStatus: 'MAINTENANCE' },
        }),
      ).toBe(0);
    });
  });

  describe('reading', () => {
    it('lists with filters and paging, and gives callers their own (MNR-A13)', async () => {
      const { assetId } = await held();
      const mine = await raised(assetId, holder.agent);
      const other = await raised(await asset(), manager.agent);
      await act(manager.agent, other.id, 'assign', { technicianId: tech.userId });

      const all = (await manager.agent.get(PATH)).body as TicketList;
      const assigned = (await manager.agent.get(`${PATH}?status=assigned`)).body as TicketList;
      const byAsset = (await manager.agent.get(`${PATH}?assetId=${assetId}`)).body as TicketList;
      const critical = (await manager.agent.get(`${PATH}?priority=critical`)).body as TicketList;
      const page = (await manager.agent.get(`${PATH}?page=2&pageSize=1`)).body as TicketList;
      const techQueue = (await tech.agent.get(`${PATH}?assignedToMe=true`)).body as TicketList;
      const notMine = (await manager.agent.get(`${PATH}?assignedToMe=false`)).body as TicketList;
      const badFlag = await manager.agent.get(`${PATH}?assignedToMe=yes`);
      const holderOwn = (await holder.agent.get(MINE)).body as TicketList;
      const techOwn = (await tech.agent.get(MINE)).body as TicketList;

      expect(all.totalItems).toBe(2);
      expect(assigned.items.map((item) => item.id)).toEqual([other.id]);
      expect(byAsset.items.map((item) => item.id)).toEqual([mine.id]);
      expect(critical.items).toEqual([]);
      expect(page.items).toHaveLength(1);
      expect(techQueue.items.map((item) => item.id)).toEqual([other.id]);
      expect(notMine.totalItems).toBe(2);
      expect(badFlag.status).toBe(400);
      expect(holderOwn.items.map((item) => item.id)).toEqual([mine.id]);
      expect(techOwn.items.map((item) => item.id)).toEqual([other.id]);
    });

    it('lists active technicians with id, email and name only (MNR-A14)', async () => {
      const gone = await caller('gone-tech@example.test', 'it_support', undefined);
      await testApp.prisma.user.update({ where: { id: gone.userId }, data: { isActive: false } });

      const response = await manager.agent.get(`${PATH}/technicians`);

      expect(response.status).toBe(200);
      const technicians = response.body as Record<string, unknown>[];
      expect(technicians.map((item) => item.email)).toEqual([
        'admin@example.test',
        'seed-admin@example.test',
        'tech@example.test',
      ]);
      expect(Object.keys(technicians[2] ?? {}).sort()).toEqual(['email', 'fullName', 'id']);
      expect(technicians[2]).toMatchObject({ fullName: 'Synthetic tech@example.test' });
    });
  });

  describe('service reports (MNT-6)', () => {
    function upload(agent: TestAgent, id: string, kind = 'service_report') {
      return agent
        .post(`${PATH}/${id}/documents`)
        .field('kind', kind)
        .attach('file', samplePdf(), { filename: 'Report.pdf', contentType: 'application/pdf' });
    }

    it('refuses an upload without a file (MNR-A15)', async () => {
      const { assetId } = await held();
      const ticket = await raised(assetId, holder.agent);
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });

      const response = await tech.agent
        .post(`${PATH}/${ticket.id}/documents`)
        .field('kind', 'service_report');

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'FILE_REQUIRED' });
      expect(await auditCount('maintenance.document.upload')).toBe(0);
    });

    it('lets the assignee upload; the file is quarantined and follows the ticket scope (MNR-A15, MNR-S07)', async () => {
      const { assetId } = await held();
      const ticket = await raised(assetId, holder.agent);
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });
      const otherTech = await caller('tech2@example.test', 'it_support', itDepartment);

      const byTech = await upload(tech.agent, ticket.id);
      const byOther = await upload(otherTech.agent, ticket.id);
      const byHolder = await upload(holder.agent, ticket.id);

      expect(byTech.status).toBe(201);
      expect(byTech.body).toMatchObject({ kind: 'service_report', scanStatus: 'quarantined' });
      expect(byOther.status).toBe(404);
      expect(byHolder.status).toBe(403);
      const documentId = (byTech.body as { id: string }).id;
      const stored = await testApp.prisma.assetDocument.findUniqueOrThrow({
        where: { id: documentId },
      });
      expect(stored.maintenanceRequestId).toBe(ticket.id);
      expect(await auditCount('maintenance.document.upload')).toBe(1);

      const listed = await tech.agent.get(`${PATH}/${ticket.id}/documents`);
      expect(listed.status).toBe(200);
      expect((listed.body as { id: string }[]).map((item) => item.id)).toEqual([documentId]);
      expect((await holder.agent.get(`${PATH}/${ticket.id}/documents`)).status).toBe(403);
      const quarantined = await tech.agent.get(
        `${PATH}/${ticket.id}/documents/${documentId}/download`,
      );
      expect(quarantined.status).toBe(409);
      expect(quarantined.body).toMatchObject({ code: 'DOCUMENT_NOT_AVAILABLE' });
    });

    it('downloads a clean report for the ticket scope, and hides it from other assets (MNR-S07)', async () => {
      scanner.verdict = 'clean';
      const assetId = await asset({ departmentId: itDepartment });
      const ticket = await raised(assetId);
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });
      const documentId = ((await upload(tech.agent, ticket.id, 'invoice')).body as { id: string })
        .id;
      const other = await asset();

      const download = await manager.agent.get(
        `${PATH}/${ticket.id}/documents/${documentId}/download`,
      );
      const viaOtherAsset = await manager.agent.get(
        `${ASSETS}/${other}/documents/${documentId}/download`,
      );
      const viaAsset = await manager.agent.get(`${ASSETS}/${assetId}/documents`);
      const hrManager = await caller('dm-hr@example.test', 'department_manager', hrDepartment);

      expect(download.status).toBe(200);
      expect(download.headers['content-disposition']).toContain('attachment');
      expect(viaOtherAsset.status).toBe(404);
      expect((viaAsset.body as { id: string }[]).map((item) => item.id)).toEqual([documentId]);
      expect((await hrManager.agent.get(`${PATH}/${ticket.id}/documents`)).status).toBe(404);
    });
  });

  describe('security', () => {
    it.each(ROLE_CODES)('%s calling every maintenance endpoint (MNR-S01)', async (role) => {
      const who = await caller(`${role}-x@example.test`, role, itDepartment);
      const own = await held(who);
      const free = await asset();
      const ticket = await raised(free);

      const list = await who.agent.get(PATH);
      const create = await raise(who.agent, own.assetId);
      const createOther = await raise(who.agent, await asset());
      const read = await who.agent.get(`${PATH}/${ticket.id}`);
      const technicians = await who.agent.get(`${PATH}/technicians`);
      const assign = await who.agent
        .post(`${PATH}/${ticket.id}/assign`)
        .send({ technicianId: tech.userId });
      const mine = await who.agent.get(MINE);

      const readers = ['super_admin', 'asset_manager', 'it_support'];
      const managers = ['super_admin', 'asset_manager'];
      const anyAsset = ['super_admin', 'asset_manager', 'it_support'];
      expect(list.status).toBe(readers.includes(role) || role === 'department_manager' ? 200 : 403);
      expect(create.status).toBe(201);
      expect(createOther.status).toBe(anyAsset.includes(role) ? 201 : 404);
      expect(read.status).toBe(readers.includes(role) ? 200 : 404);
      expect(technicians.status).toBe(managers.includes(role) ? 200 : 403);
      expect(assign.status).toBe(managers.includes(role) ? 200 : 403);
      expect(mine.status).toBe(200);
    });

    it('refuses anonymous, pending-password, deactivated and unlinked callers (MNR-S01)', async () => {
      const { assetId } = await held();
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['asset_manager'],
        mustChangePassword: true,
      });
      const pendingPassword = await signIn(testApp.server, 'pending@example.test');
      const gone = await caller('gone@example.test', 'asset_manager', undefined);
      await testApp.prisma.user.update({
        where: { id: gone.userId },
        data: { isActive: false },
      });
      const unlinked = await caller('unlinked@example.test', 'employee', undefined);

      expect((await request(testApp.server).get(PATH)).status).toBe(401);
      expect((await raise(pendingPassword, assetId)).status).toBe(403);
      expect((await raise(gone.agent, assetId)).status).toBe(401);
      expect((await raise(unlinked.agent, assetId)).status).toBe(404);
    });

    it('hides held assets of others from employees and Department Managers (MNR-S02, BR-30)', async () => {
      const dm = await caller('dm@example.test', 'department_manager', itDepartment);
      const { assetId } = await held();

      const byDm = await raise(dm.agent, assetId);
      const stranger = await caller('stranger@example.test', 'employee', itDepartment);
      const byStranger = await raise(stranger.agent, assetId);

      expect(byDm.status).toBe(404);
      expect(byStranger.status).toBe(404);
    });

    it("keeps IT Support off another technician's ticket and logs it (MNR-S03, BR-31)", async () => {
      const otherTech = await caller('tech2@example.test', 'it_support', itDepartment);
      const ticket = await raised(await asset());
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });
      const warn = jest.spyOn(Logger.prototype, 'warn');

      const start = await otherTech.agent.post(`${PATH}/${ticket.id}/start`).send({});
      const edit = await otherTech.agent.patch(`${PATH}/${ticket.id}`).send({
        priority: 'low',
        serviceProvider: null,
        repairCost: null,
        expectedUpdatedAt: ticket.updatedAt,
      });

      expect(start.status).toBe(404);
      expect(edit.status).toBe(404);
      const logged = warn.mock.calls.map((call) => JSON.stringify(call));
      expect(logged.some((line) => line.includes('authz.denied') && line.includes(ticket.id))).toBe(
        true,
      );
      warn.mockRestore();
    });

    it('keeps employees off the workflow (MNR-S04)', async () => {
      const { assetId } = await held();
      const ticket = await raised(assetId, holder.agent);

      expect(
        (await holder.agent.post(`${PATH}/${ticket.id}/assign`).send({ technicianId: tech.userId }))
          .status,
      ).toBe(403);
      expect(
        (await tech.agent.post(`${PATH}/${ticket.id}/assign`).send({ technicianId: tech.userId }))
          .status,
      ).toBe(403);
      expect((await holder.agent.post(`${PATH}/${ticket.id}/start`).send({})).status).toBe(403);
      expect(
        (await holder.agent.post(`${PATH}/${ticket.id}/complete`).send(completion())).status,
      ).toBe(403);
    });

    it("limits a Department Manager to its department's requests (MNR-S05)", async () => {
      const dm = await caller('dm@example.test', 'department_manager', itDepartment);
      const hrEmployee = await caller('hr@example.test', 'employee', hrDepartment);
      const inside = await raised((await held()).assetId, holder.agent);
      const outside = await raised((await held(hrEmployee)).assetId, hrEmployee.agent);

      const list = (await dm.agent.get(PATH)).body as TicketList;

      expect(list.items.map((item) => item.id)).toEqual([inside.id]);
      expect((await dm.agent.get(`${PATH}/${inside.id}`)).status).toBe(200);
      expect((await dm.agent.get(`${PATH}/${outside.id}`)).status).toBe(404);
    });

    it('keeps texts and cost out of the audit rows, and refuses foreign origins (MNR-S08)', async () => {
      const assetId = await asset();
      const ticket = (await raise(manager.agent, assetId, { issueDescription: 'SECRET-ISSUE' }))
        .body as Ticket;
      await act(manager.agent, ticket.id, 'assign', { technicianId: tech.userId });
      await act(tech.agent, ticket.id, 'start');
      await act(tech.agent, ticket.id, 'pause', { note: 'SECRET-NOTE' });
      await act(tech.agent, ticket.id, 'resume');
      await act(
        tech.agent,
        ticket.id,
        'complete',
        completion({
          resolutionNotes: 'SECRET-RESOLUTION',
          repairCost: '987.65',
          serviceProvider: 'SECRET-PROVIDER',
        }),
      );

      const rows = await testApp.prisma.auditLog.findMany({
        where: { action: { startsWith: 'maintenance.' } },
      });
      const text = JSON.stringify(rows);
      for (const secret of [
        'SECRET-ISSUE',
        'SECRET-NOTE',
        'SECRET-RESOLUTION',
        '987.65',
        'SECRET-PROVIDER',
      ]) {
        expect(text).not.toContain(secret);
      }
      const foreign = await manager.agent
        .post(PATH)
        .set('Origin', 'https://evil.example')
        .send({ assetId: await asset(), issueDescription: 'x', priority: 'low' });
      expect(foreign.status).toBe(403);
    });
  });
});
