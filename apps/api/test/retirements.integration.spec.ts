import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { todayInTimeZone } from '../src/assignments/assignment-rules';
import { FILE_SCANNER } from '../src/assets/documents/file-scanner';
import type { FileScanner, ScanVerdict } from '../src/assets/documents/file-scanner';
import { AuditService } from '../src/audit/audit.service';
import { samplePdf } from './support/sample-files';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const ASSETS = '/api/v1/assets';
const ASSIGNMENTS = '/api/v1/assignments';
const RETURNS = '/api/v1/returns';
const TRANSFERS = '/api/v1/transfers';
const MAINTENANCE = '/api/v1/maintenance-requests';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

interface Asset {
  id: string;
  name: string;
  status: string;
  condition: string;
  updatedAt: string;
  [field: string]: unknown;
}

interface Retirement {
  assetId: string;
  reason: string;
  retirementDate: string;
  disposalMethod: string | null;
  disposalDate: string | null;
  disposalValue: string | null;
  notes: string | null;
  retiredBy: string;
  updatedAt: string;
}

interface Lifecycle {
  currentStage: string | null;
  stages: { stage: string; reachedAt: string | null }[];
}

interface Caller {
  agent: TestAgent;
  userId: string;
  employeeId: string | undefined;
}

/** Stands in for the scanner Security will choose (SEC-12); test-only. */
class FakeScanner implements FileScanner {
  scan(): Promise<ScanVerdict> {
    return Promise.resolve('unavailable');
  }
}

describe('asset retirement endpoints (M10)', () => {
  let testApp: TestApp;
  let uploadDir: string;
  let admin: TestAgent;
  let manager: Caller;
  let holder: Caller;
  let itDepartment: string;
  let branch: string;
  let monitorCategory: string;
  const today = (): string => todayInTimeZone('UTC', new Date());
  const tomorrow = (): string => {
    const value = new Date(`${today()}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() + 1);
    return value.toISOString().slice(0, 10);
  };

  beforeAll(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), 'itam-retirement-'));
    testApp = await createTestApp({ uploadDir }, (builder) =>
      builder.overrideProvider(FILE_SCANNER).useValue(new FakeScanner()),
    );
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    itDepartment = (await testApp.prisma.department.create({ data: { code: 'IT', name: 'IT' } }))
      .id;
    await testApp.prisma.location.create({ data: { code: 'HQ', name: 'Head office' } });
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
  });

  afterAll(async () => {
    await testApp.app.close();
    await rm(uploadDir, { recursive: true, force: true });
  });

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

  async function asset(): Promise<Asset> {
    const response = await manager.agent.post(ASSETS).send({
      name: 'Synthetic monitor',
      categoryId: monitorCategory,
      condition: 'good',
      purchaseDate: '2026-01-15',
    });
    expect(response.status).toBe(201);
    return response.body as Asset;
  }

  async function read(id: string): Promise<Asset> {
    return (await manager.agent.get(`${ASSETS}/${id}`)).body as Asset;
  }

  async function held(): Promise<{ assetId: string; assignmentId: string }> {
    const { id: assetId } = await asset();
    const created = await manager.agent
      .post(ASSIGNMENTS)
      .send({ assetId, employeeId: holder.employeeId, allocatedOn: today(), condition: 'good' });
    expect(created.status).toBe(201);
    const assignmentId = (created.body as { id: string }).id;
    expect((await holder.agent.post(`${ASSIGNMENTS}/${assignmentId}/acknowledge`)).status).toBe(
      200,
    );
    return { assetId, assignmentId };
  }

  function retire(by: TestAgent, current: Asset, changes: Record<string, unknown> = {}) {
    return by.post(`${ASSETS}/${current.id}/retirement`).send({
      reason: 'End of life',
      retirementDate: today(),
      expectedUpdatedAt: current.updatedAt,
      ...changes,
    });
  }

  async function retired(changes: Record<string, unknown> = {}): Promise<Asset> {
    const current = await asset();
    const response = await retire(manager.agent, current, changes);
    expect(response.status).toBe(201);
    return read(current.id);
  }

  function editBody(current: Asset): Record<string, unknown> {
    const fields = [
      'name',
      'manufacturer',
      'model',
      'serialNumber',
      'description',
      'purchaseDate',
      'purchaseCost',
      'vendor',
      'invoiceNumber',
      'warrantyStartDate',
      'warrantyEndDate',
      'warrantyProvider',
      'warrantyReference',
      'amcDetails',
      'condition',
      'remarks',
      'customValues',
    ];
    return {
      ...Object.fromEntries(fields.map((field) => [field, current[field] ?? null])),
      customValues: current['customValues'] ?? {},
      locationId: null,
      departmentId: null,
      name: 'Renamed',
      expectedUpdatedAt: current.updatedAt,
    };
  }

  async function auditCount(action: string): Promise<number> {
    return testApp.prisma.auditLog.count({ where: { action } });
  }

  async function assetStatus(id: string): Promise<string> {
    return (await testApp.prisma.asset.findUniqueOrThrow({ where: { id } })).status;
  }

  describe('retiring', () => {
    it('retires an available asset with its disposal details (RTR-A01)', async () => {
      const current = await asset();

      const response = await retire(manager.agent, current, {
        disposalMethod: 'recycled',
        disposalDate: today(),
        disposalValue: '15.50',
        notes: 'Synthetic note',
      });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        assetId: current.id,
        reason: 'End of life',
        retirementDate: today(),
        disposalMethod: 'recycled',
        disposalDate: today(),
        disposalValue: '15.50',
        notes: 'Synthetic note',
        retiredBy: 'am@example.test',
      });
      expect(await assetStatus(current.id)).toBe('RETIRED');
      const events = await testApp.prisma.assetLifecycleEvent.findMany({
        where: { assetId: current.id, toStatus: 'RETIRED' },
      });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ fromStatus: 'AVAILABLE', reason: 'Retired: End of life' });
      const audit = await testApp.prisma.auditLog.findMany({ where: { action: 'asset.retire' } });
      expect(audit).toHaveLength(1);
      expect(audit[0]?.metadata).toEqual({
        fromStatus: 'available',
        disposalRecorded: true,
        closedReturnId: null,
        cancelledMaintenanceRequestId: null,
      });
    });

    it('retires a lost asset without disposal details (RTR-A02)', async () => {
      const current = await asset();
      const lost = await manager.agent
        .patch(`${ASSETS}/${current.id}/status`)
        .send({ status: 'lost', reason: 'Missing', expectedUpdatedAt: current.updatedAt });
      expect(lost.status).toBe(200);

      const response = await retire(manager.agent, lost.body as Asset);

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        disposalMethod: null,
        disposalDate: null,
        disposalValue: null,
      });
    });

    it('closes a waiting return as retired (RTR-A03, RTR-1)', async () => {
      const { assetId, assignmentId } = await held();
      const returned = await manager.agent
        .post(RETURNS)
        .send({ assignmentId, returnedOn: today(), condition: 'damaged' });
      expect(returned.status).toBe(201);
      const returnId = (returned.body as { id: string }).id;

      const response = await retire(manager.agent, await read(assetId));

      expect(response.status).toBe(201);
      const closed = await testApp.prisma.assetReturn.findUniqueOrThrow({
        where: { id: returnId },
      });
      expect(closed).toMatchObject({
        status: 'COMPLETED',
        inspectionOutcome: 'RETIRED',
        inspectionCondition: 'DAMAGED',
        inspectedById: manager.userId,
      });
      const queue = (await manager.agent.get(`${RETURNS}?status=pending_inspection`)).body as {
        totalItems: number;
      };
      expect(queue.totalItems).toBe(0);
      const viaApi = (await manager.agent.get(`${RETURNS}/${returnId}`)).body as {
        inspectionOutcome: string;
      };
      expect(viaApi.inspectionOutcome).toBe('retired');
      const audit = await testApp.prisma.auditLog.findFirstOrThrow({
        where: { action: 'asset.retire' },
      });
      expect(audit.metadata).toMatchObject({
        fromStatus: 'pending_inspection',
        closedReturnId: returnId,
      });
    });

    it('cancels a maintenance request in progress (RTR-A04, RTR-5)', async () => {
      const current = await asset();
      const ticket = await manager.agent
        .post(MAINTENANCE)
        .send({ assetId: current.id, issueDescription: 'Dead pixels', priority: 'low' });
      expect(ticket.status).toBe(201);
      const ticketId = (ticket.body as { id: string }).id;
      expect(
        (
          await manager.agent.post(`${MAINTENANCE}/${ticketId}/assign`).send({
            technicianId: (await caller('it@example.test', 'it_support', undefined)).userId,
          })
        ).status,
      ).toBe(200);
      expect((await manager.agent.post(`${MAINTENANCE}/${ticketId}/start`)).status).toBe(200);
      expect(await assetStatus(current.id)).toBe('MAINTENANCE');

      const response = await retire(manager.agent, await read(current.id));

      expect(response.status).toBe(201);
      const request = await testApp.prisma.assetMaintenanceRequest.findUniqueOrThrow({
        where: { id: ticketId },
      });
      expect(request).toMatchObject({ status: 'CANCELLED', cancelReason: 'Asset retired' });
      expect(
        await testApp.prisma.assetMaintenanceEvent.count({
          where: { requestId: ticketId, toStatus: 'CANCELLED' },
        }),
      ).toBe(1);
      expect(await assetStatus(current.id)).toBe('RETIRED');
    });

    it('cancels an open request on an available asset (RTR-A05)', async () => {
      const current = await asset();
      const ticket = await manager.agent
        .post(MAINTENANCE)
        .send({ assetId: current.id, issueDescription: 'Loose stand', priority: 'low' });
      expect(ticket.status).toBe(201);

      expect((await retire(manager.agent, await read(current.id))).status).toBe(201);

      expect(
        await testApp.prisma.assetMaintenanceRequest.count({ where: { status: 'CANCELLED' } }),
      ).toBe(1);
    });

    it('refuses to retire a held or reserved asset (RTR-A06, BR-36)', async () => {
      const { assetId } = await held();
      const reservedAsset = await asset();
      const reserved = await manager.agent.post(ASSIGNMENTS).send({
        assetId: reservedAsset.id,
        employeeId: holder.employeeId,
        allocatedOn: today(),
        condition: 'good',
      });
      expect(reserved.status).toBe(201);

      const assigned = await retire(manager.agent, await read(assetId));
      const pending = await retire(manager.agent, await read(reservedAsset.id));

      expect([assigned.status, (assigned.body as { code: string }).code]).toEqual([
        409,
        'ASSET_HELD',
      ]);
      expect([pending.status, (pending.body as { code: string }).code]).toEqual([
        409,
        'ASSET_HELD',
      ]);
      expect(await auditCount('asset.retire')).toBe(0);
    });

    it('refuses to retire a held asset that is in repair, and changes nothing (RTR-A20, H-01)', async () => {
      const { assetId, assignmentId } = await held();
      const ticket = await holder.agent
        .post(MAINTENANCE)
        .send({ assetId, issueDescription: 'Cracked screen', priority: 'high' });
      expect(ticket.status).toBe(201);
      const ticketId = (ticket.body as { id: string }).id;
      expect(
        (
          await manager.agent.post(`${MAINTENANCE}/${ticketId}/assign`).send({
            technicianId: (await caller('it@example.test', 'it_support', undefined)).userId,
          })
        ).status,
      ).toBe(200);
      expect((await manager.agent.post(`${MAINTENANCE}/${ticketId}/start`)).status).toBe(200);
      // In repair the asset shows Maintenance, but the holder's assignment stays active.
      expect(await assetStatus(assetId)).toBe('MAINTENANCE');

      const response = await retire(manager.agent, await read(assetId));

      expect([response.status, (response.body as { code: string }).code]).toEqual([
        409,
        'ASSET_HELD',
      ]);
      expect(await assetStatus(assetId)).toBe('MAINTENANCE');
      expect(
        (await testApp.prisma.assetAssignment.findUniqueOrThrow({ where: { id: assignmentId } }))
          .status,
      ).toBe('ACTIVE');
      expect(
        (
          await testApp.prisma.assetMaintenanceRequest.findUniqueOrThrow({
            where: { id: ticketId },
          })
        ).status,
      ).toBe('IN_PROGRESS');
      expect(await testApp.prisma.assetRetirement.count()).toBe(0);
      expect(await auditCount('asset.retire')).toBe(0);
    });

    it.each(['PENDING_APPROVAL', 'PENDING_ACKNOWLEDGEMENT'] as const)(
      'refuses to retire an asset in repair with a %s assignment (RTR-A21, H-01)',
      async (status) => {
        // Seeded directly: the guard also covers a handover that is not finished yet.
        const { id: assetId } = await asset();
        const { employeeId } = holder;
        if (employeeId === undefined) throw new Error('The holder needs an employee record');
        await testApp.prisma.assetAssignment.create({
          data: {
            assetId,
            employeeId,
            status,
            allocatedOn: new Date(`${today()}T00:00:00Z`),
            conditionAtAllocation: 'GOOD',
            allocatedById: manager.userId,
          },
        });
        await testApp.prisma.asset.update({
          where: { id: assetId },
          data: { status: 'MAINTENANCE' },
        });

        const response = await retire(manager.agent, await read(assetId));

        expect([response.status, (response.body as { code: string }).code]).toEqual([
          409,
          'ASSET_HELD',
        ]);
        expect(await assetStatus(assetId)).toBe('MAINTENANCE');
        expect(await testApp.prisma.assetRetirement.count()).toBe(0);
        expect(await auditCount('asset.retire')).toBe(0);
      },
    );

    it('refuses a second retirement, a stale copy and a future date (RTR-A07 to RTR-A09)', async () => {
      const current = await asset();
      const stale = await retire(manager.agent, {
        ...current,
        updatedAt: '2020-01-01T00:00:00.000Z',
      });
      const future = await retire(manager.agent, current, { retirementDate: tomorrow() });
      expect((await retire(manager.agent, current)).status).toBe(201);
      const again = await retire(manager.agent, await read(current.id));

      expect([stale.status, (stale.body as { code: string }).code]).toEqual([409, 'STALE_UPDATE']);
      expect([future.status, (future.body as { code: string }).code]).toEqual([
        400,
        'INVALID_RETIREMENT_DATE',
      ]);
      expect([again.status, (again.body as { code: string }).code]).toEqual([409, 'ASSET_RETIRED']);
    });

    it('lets only one of two simultaneous retirements win (RTR-A18)', async () => {
      const current = await asset();

      const [first, second] = await Promise.all([
        retire(manager.agent, current),
        retire(admin, current),
      ]);

      expect([first.status, second.status].sort()).toEqual([201, 409]);
      expect(await testApp.prisma.assetRetirement.count()).toBe(1);
    });

    it('rolls everything back when the audit write fails (RTR-A19)', async () => {
      const { assetId, assignmentId } = await held();
      const returned = await manager.agent
        .post(RETURNS)
        .send({ assignmentId, returnedOn: today(), condition: 'fair' });
      expect(returned.status).toBe(201);
      const audit = testApp.app.get(AuditService);
      const spy = jest.spyOn(audit, 'record').mockRejectedValueOnce(new Error('audit down'));

      const response = await retire(manager.agent, await read(assetId));

      spy.mockRestore();
      expect(response.status).toBe(500);
      expect(await assetStatus(assetId)).toBe('PENDING_INSPECTION');
      expect(await testApp.prisma.assetRetirement.count()).toBe(0);
      expect(
        (
          await testApp.prisma.assetReturn.findUniqueOrThrow({
            where: { id: (returned.body as { id: string }).id },
          })
        ).status,
      ).toBe('PENDING_INSPECTION');
    });
  });

  describe('disposal recorded later (RTR-2)', () => {
    it('records and then changes the disposal, each audited (RTR-A10)', async () => {
      const current = await retired();
      const before = (await manager.agent.get(`${ASSETS}/${current.id}/retirement`))
        .body as Retirement;

      const first = await manager.agent.patch(`${ASSETS}/${current.id}/retirement`).send({
        disposalMethod: 'sold',
        disposalDate: today(),
        disposalValue: '40.00',
        expectedUpdatedAt: before.updatedAt,
      });
      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ disposalMethod: 'sold', disposalValue: '40.00' });

      const stale = await manager.agent.patch(`${ASSETS}/${current.id}/retirement`).send({
        disposalMethod: 'donated',
        disposalDate: today(),
        disposalValue: null,
        expectedUpdatedAt: before.updatedAt,
      });
      expect([stale.status, (stale.body as { code: string }).code]).toEqual([409, 'STALE_UPDATE']);

      const second = await manager.agent.patch(`${ASSETS}/${current.id}/retirement`).send({
        disposalMethod: 'donated',
        disposalDate: today(),
        disposalValue: null,
        expectedUpdatedAt: (first.body as Retirement).updatedAt,
      });
      expect(second.status).toBe(200);
      expect(second.body).toMatchObject({ disposalMethod: 'donated', disposalValue: null });

      const audit = await testApp.prisma.auditLog.findMany({
        where: { action: 'asset.disposal' },
        orderBy: { createdAt: 'asc' },
      });
      expect(audit.map((row) => row.metadata)).toEqual([
        { changedFields: ['disposalMethod', 'disposalDate', 'disposalValue'] },
        { changedFields: ['disposalMethod', 'disposalValue'] },
      ]);
    });

    it('refuses a disposal date before retirement or in the future (RTR-A11)', async () => {
      const current = await retired({ retirementDate: '2026-02-01' });
      const record = (await manager.agent.get(`${ASSETS}/${current.id}/retirement`))
        .body as Retirement;

      for (const disposalDate of ['2026-01-31', tomorrow()]) {
        const response = await manager.agent.patch(`${ASSETS}/${current.id}/retirement`).send({
          disposalMethod: 'scrapped',
          disposalDate,
          disposalValue: null,
          expectedUpdatedAt: record.updatedAt,
        });
        expect([response.status, (response.body as { code: string }).code]).toEqual([
          400,
          'INVALID_DISPOSAL_DATE',
        ]);
      }
    });

    it('answers 404 for an asset that is not retired (RTR-A12)', async () => {
      const current = await asset();

      const read404 = await manager.agent.get(`${ASSETS}/${current.id}/retirement`);
      const patch404 = await manager.agent.patch(`${ASSETS}/${current.id}/retirement`).send({
        disposalMethod: 'sold',
        disposalDate: today(),
        disposalValue: '1.00',
        expectedUpdatedAt: current.updatedAt,
      });

      expect(read404.status).toBe(404);
      expect(patch404.status).toBe(404);
    });
  });

  describe('a retired asset (RTR-3, BR-34)', () => {
    it('cannot be edited, given AMC contracts or moved (RTR-A13)', async () => {
      const current = await retired();
      const department = await testApp.prisma.department.create({
        data: { code: 'OPS', name: 'Operations' },
      });

      const edit = await manager.agent.patch(`${ASSETS}/${current.id}`).send(editBody(current));
      const amc = await manager.agent.post(`${ASSETS}/${current.id}/amc-contracts`).send({
        vendor: 'Synthetic AMC',
        contractReference: 'AMC-1',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      });
      const location = await manager.agent.post(TRANSFERS).send({
        assetId: current.id,
        kind: 'location',
        toLocationId: branch,
        transferDate: today(),
        reason: 'Move',
      });
      const toDepartment = await manager.agent.post(TRANSFERS).send({
        assetId: current.id,
        kind: 'department',
        toDepartmentId: department.id,
        transferDate: today(),
        reason: 'Move',
      });

      for (const response of [edit, amc, location, toDepartment]) {
        expect([response.status, (response.body as { code: string }).code]).toEqual([
          409,
          'ASSET_RETIRED',
        ]);
      }
    });

    it('cannot be allocated, found or repaired (RTR-A14)', async () => {
      const current = await retired();

      const allocate = await manager.agent.post(ASSIGNMENTS).send({
        assetId: current.id,
        employeeId: holder.employeeId,
        allocatedOn: today(),
        condition: 'good',
      });
      const found = await manager.agent
        .patch(`${ASSETS}/${current.id}/status`)
        .send({ status: 'available', reason: 'Back', expectedUpdatedAt: current.updatedAt });
      const repair = await manager.agent
        .post(MAINTENANCE)
        .send({ assetId: current.id, issueDescription: 'Broken', priority: 'low' });

      expect([allocate.status, (allocate.body as { code: string }).code]).toEqual([
        409,
        'ASSET_NOT_AVAILABLE',
      ]);
      expect([found.status, (found.body as { code: string }).code]).toEqual([
        409,
        'INVALID_STATUS_TRANSITION',
      ]);
      expect([repair.status, (repair.body as { code: string }).code]).toEqual([
        409,
        'ASSET_NOT_SERVICEABLE',
      ]);
    });

    it('still takes documents and keeps its history readable (RTR-A15, RTR-A16)', async () => {
      const current = await retired();

      const upload = await manager.agent
        .post(`${ASSETS}/${current.id}/documents`)
        .field('kind', 'document')
        .attach('file', samplePdf(), {
          filename: 'Disposal certificate.pdf',
          contentType: 'application/pdf',
        });

      expect(upload.status).toBe(201);
      for (const path of ['', '/history', '/documents', '/warranty', '/retirement', '/lifecycle']) {
        expect((await manager.agent.get(`${ASSETS}/${current.id}${path}`)).status).toBe(200);
      }
    });
  });

  describe('lifecycle (RTR-4)', () => {
    it('derives the stages of an asset that was used, returned, repaired and retired (RTR-A17)', async () => {
      const { assetId, assignmentId } = await held();
      const returned = await manager.agent
        .post(RETURNS)
        .send({ assignmentId, returnedOn: today(), condition: 'damaged' });
      expect(returned.status).toBe(201);
      expect(
        (
          await admin
            .post(`${RETURNS}/${(returned.body as { id: string }).id}/inspect`)
            .send({ outcome: 'maintenance', condition: 'damaged' })
        ).status,
      ).toBe(200);
      expect((await retire(manager.agent, await read(assetId))).status).toBe(201);

      const response = await holder.agent.get(`${ASSETS}/${assetId}/lifecycle`);
      expect(response.status).toBe(404);
      const lifecycle = (await manager.agent.get(`${ASSETS}/${assetId}/lifecycle`))
        .body as Lifecycle;

      expect(lifecycle.currentStage).toBe('retirement');
      expect(lifecycle.stages.map((entry) => entry.stage)).toEqual([
        'procurement',
        'registration',
        'available',
        'allocation',
        'active_usage',
        'maintenance',
        'return',
        'reallocation',
        'retirement',
      ]);
      const reached = Object.fromEntries(
        lifecycle.stages.map((entry) => [entry.stage, entry.reachedAt !== null]),
      );
      expect(reached).toEqual({
        procurement: true,
        registration: true,
        available: true,
        allocation: true,
        active_usage: true,
        maintenance: true,
        return: true,
        reallocation: false,
        retirement: true,
      });
    });
  });

  describe('security', () => {
    it('lets only assets.retire retire or record disposal (RTR-S01)', async () => {
      const current = await asset();
      for (const [email, role] of [
        ['it2@example.test', 'it_support'],
        ['dm@example.test', 'department_manager'],
        ['emp@example.test', 'employee'],
      ] as const) {
        const other = await caller(email, role, itDepartment);
        expect((await retire(other.agent, current)).status).toBe(403);
        expect(
          (
            await other.agent
              .patch(`${ASSETS}/${current.id}/retirement`)
              .send({ disposalMethod: 'sold', disposalDate: today(), disposalValue: null })
          ).status,
        ).toBe(403);
      }
      expect(await assetStatus(current.id)).toBe('AVAILABLE');
    });

    it('refuses anonymous, cross-origin, malformed and over-posted requests (RTR-S02, S04 to S06)', async () => {
      const current = await asset();

      const anonymous = await request(testApp.server)
        .post(`${ASSETS}/${current.id}/retirement`)
        .send({ reason: 'x', retirementDate: today(), expectedUpdatedAt: current.updatedAt });
      const crossOrigin = await manager.agent
        .post(`${ASSETS}/${current.id}/retirement`)
        .set('Origin', 'https://evil.example')
        .send({ reason: 'x', retirementDate: today(), expectedUpdatedAt: current.updatedAt });
      const malformed = await retire(manager.agent, { ...current, id: 'not-a-uuid' });
      const overPosted = await retire(manager.agent, current, {
        status: 'available',
        retiredById: manager.userId,
      });
      const blank = await retire(manager.agent, current, { reason: '   ' });
      const badValue = await retire(manager.agent, current, { disposalValue: '-1' });
      const badMethod = await retire(manager.agent, current, { disposalMethod: 'burned' });

      expect(anonymous.status).toBe(401);
      expect(crossOrigin.status).toBe(403);
      expect(malformed.status).toBe(400);
      for (const response of [overPosted, blank, badValue, badMethod]) {
        expect([response.status, (response.body as { code: string }).code]).toEqual([
          400,
          'VALIDATION_FAILED',
        ]);
      }
      expect(await assetStatus(current.id)).toBe('AVAILABLE');
    });

    it('hides the retirement and lifecycle outside the asset scope (RTR-S03)', async () => {
      const current = await retired();
      const other = await caller('dm2@example.test', 'department_manager', itDepartment);

      expect((await other.agent.get(`${ASSETS}/${current.id}/retirement`)).status).toBe(404);
      expect((await other.agent.get(`${ASSETS}/${current.id}/lifecycle`)).status).toBe(404);
      expect((await manager.agent.get(`${ASSETS}/${UNKNOWN}/lifecycle`)).status).toBe(404);
    });

    it('keeps the reason, notes and value out of the audit rows (RTR-S07)', async () => {
      await retired({
        reason: 'Secret-reason-text',
        notes: 'Secret-note-text',
        disposalValue: '123.45',
        disposalMethod: 'sold',
        disposalDate: today(),
      });

      const rows = await testApp.prisma.auditLog.findMany({ where: { action: 'asset.retire' } });
      const text = JSON.stringify(rows);
      expect(text).not.toContain('Secret-reason-text');
      expect(text).not.toContain('Secret-note-text');
      expect(text).not.toContain('123.45');
    });
  });
});
