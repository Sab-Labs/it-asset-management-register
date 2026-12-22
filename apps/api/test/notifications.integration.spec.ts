import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { todayInTimeZone } from '../src/assignments/assignment-rules';
import type { NotificationType } from '../src/generated/prisma/enums';
import { ExpiryNotificationsUseCase } from '../src/notifications/use-cases/expiry-notifications.use-case';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const PATH = '/api/v1/notifications';
const ASSETS = '/api/v1/assets';
const ASSIGNMENTS = '/api/v1/assignments';
const RETURNS = '/api/v1/returns';
const TRANSFERS = '/api/v1/transfers';
const MAINTENANCE = '/api/v1/maintenance-requests';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';
/** A fixed day for the expiry job, so the reminder windows do not depend on the clock. */
const RUN_DAY = '2027-01-10';

interface Notice {
  id: string;
  type: string;
  title: string;
  message: string;
  assetId: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

interface NoticePage {
  items: Notice[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

interface Caller {
  agent: TestAgent;
  userId: string;
  employeeId: string | undefined;
}

describe('notifications', () => {
  let testApp: TestApp;
  let itDepartment: string;
  let hr: string;
  let headOffice: string;
  let branch: string;
  let category: string;
  let admin: Caller;
  let am1: Caller;
  let am2: Caller;
  let dm: Caller;
  let dmOther: Caller;
  let tech: Caller;
  let holder: Caller;
  let receiver: Caller;
  let inactiveAm: string;
  const today = (): string => todayInTimeZone('UTC', new Date());

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    itDepartment = (await testApp.prisma.department.create({ data: { code: 'IT', name: 'IT' } }))
      .id;
    hr = (await testApp.prisma.department.create({ data: { code: 'HR', name: 'HR' } })).id;
    headOffice = (
      await testApp.prisma.location.create({ data: { code: 'HQ', name: 'Head office' } })
    ).id;
    branch = (await testApp.prisma.location.create({ data: { code: 'BR', name: 'Branch' } })).id;
    category = (
      await testApp.prisma.assetCategory.findUniqueOrThrow({ where: { code: 'MONITOR' } })
    ).id;
    admin = await caller('admin@example.test', 'super_admin', undefined);
    am1 = await caller('am1@example.test', 'asset_manager', itDepartment);
    am2 = await caller('am2@example.test', 'asset_manager', undefined);
    dm = await caller('dm@example.test', 'department_manager', itDepartment);
    dmOther = await caller('dm-hr@example.test', 'department_manager', hr);
    tech = await caller('tech@example.test', 'it_support', itDepartment);
    holder = await caller('holder@example.test', 'employee', itDepartment);
    receiver = await caller('receiver@example.test', 'employee', itDepartment);
    inactiveAm = (
      await createTestUser(testApp.prisma, {
        email: 'am-gone@example.test',
        roleCodes: ['asset_manager'],
        isActive: false,
      })
    ).id;
  });

  afterAll(async () => {
    await testApp.app.close();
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

  async function asset(changes: Record<string, unknown> = {}): Promise<string> {
    const response = await am1.agent.post(ASSETS).send({
      name: 'Synthetic monitor',
      categoryId: category,
      condition: 'good',
      purchaseDate: '2026-01-15',
      ...changes,
    });
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  async function allocate(assetId: string, who: Caller = holder): Promise<string> {
    const created = await am1.agent
      .post(ASSIGNMENTS)
      .send({ assetId, employeeId: who.employeeId, allocatedOn: today(), condition: 'good' });
    expect(created.status).toBe(201);
    return (created.body as { id: string }).id;
  }

  async function held(who: Caller = holder): Promise<{ assetId: string; assignmentId: string }> {
    const assetId = await asset();
    const assignmentId = await allocate(assetId, who);
    expect((await who.agent.post(`${ASSIGNMENTS}/${assignmentId}/acknowledge`)).status).toBe(200);
    return { assetId, assignmentId };
  }

  /** Recipient user id → how many notifications of the type they hold. */
  async function received(type: NotificationType): Promise<Record<string, number>> {
    const rows = await testApp.prisma.notification.findMany({
      where: { type },
      select: { recipientId: true },
    });
    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.recipientId] = (counts[row.recipientId] ?? 0) + 1;
    return counts;
  }

  async function clear(): Promise<void> {
    await testApp.prisma.notification.deleteMany();
  }

  describe('event notifications', () => {
    it('tells the assignee, the other Asset Manager and their Department Manager, never the actor (NOT-A01, NOT-A04)', async () => {
      const assetId = await asset();
      const assignmentId = await allocate(assetId);

      expect(await received('ASSET_ALLOCATED')).toEqual({
        [holder.userId]: 1,
        [am2.userId]: 1,
        [dm.userId]: 1,
      });
      const rows = await testApp.prisma.notification.findMany();
      expect(rows.map((row) => row.recipientId)).not.toContain(am1.userId);
      expect(rows.map((row) => row.recipientId)).not.toContain(inactiveAm);
      expect(rows.map((row) => row.recipientId)).not.toContain(dmOther.userId);
      expect(rows[0]).toMatchObject({
        assetId,
        entityType: 'assignment',
        entityId: assignmentId,
        readAt: null,
      });
    });

    it('notifies a processed return (NOT-A02)', async () => {
      const { assignmentId } = await held();
      await clear();

      const returned = await am1.agent
        .post(RETURNS)
        .send({ assignmentId, returnedOn: today(), condition: 'good' });

      expect(returned.status).toBe(201);
      expect(await received('ASSET_RETURNED')).toEqual({
        [holder.userId]: 1,
        [am2.userId]: 1,
        [dm.userId]: 1,
      });
    });

    it('notifies the holder and the receiver of an employee transfer, each once (NOT-A02)', async () => {
      const { assetId } = await held();
      await clear();

      const moved = await am1.agent.post(TRANSFERS).send({
        assetId,
        kind: 'employee',
        toEmployeeId: receiver.employeeId,
        transferDate: today(),
        reason: 'Synthetic reason',
      });

      expect(moved.status).toBe(201);
      expect(await received('ASSET_TRANSFERRED')).toEqual({
        [holder.userId]: 1,
        [receiver.userId]: 1,
        [am2.userId]: 1,
        [dm.userId]: 1,
      });
    });

    it('tells the Asset Managers about a location transfer of an unheld asset (NOT-A02)', async () => {
      const assetId = await asset({ locationId: headOffice });

      const moved = await am1.agent.post(TRANSFERS).send({
        assetId,
        kind: 'location',
        toLocationId: branch,
        transferDate: today(),
        reason: 'Synthetic reason',
      });

      expect(moved.status).toBe(201);
      expect(await received('ASSET_TRANSFERRED')).toEqual({ [am2.userId]: 1 });
    });

    it('notifies maintenance raised and completed, the holder included (NOT-A02)', async () => {
      const { assetId } = await held();
      await clear();

      const raised = await holder.agent
        .post(MAINTENANCE)
        .send({ assetId, issueDescription: 'Private issue text', priority: 'high' });
      expect(raised.status).toBe(201);
      const id = (raised.body as { id: string }).id;
      expect(await received('MAINTENANCE_CREATED')).toEqual({
        [am1.userId]: 1,
        [am2.userId]: 1,
        [dm.userId]: 1,
      });

      const step = async (by: TestAgent, action: string, body: Record<string, unknown>) => {
        const response = await by.post(`${MAINTENANCE}/${id}/${action}`).send(body);
        expect([action, response.status, response.body]).toEqual([action, 200, expect.anything()]);
      };
      await step(am1.agent, 'assign', { technicianId: tech.userId });
      await step(tech.agent, 'start', {});
      await step(tech.agent, 'complete', {
        completionDate: today(),
        resolutionNotes: 'Private resolution note',
      });

      expect(await received('MAINTENANCE_COMPLETED')).toEqual({
        [holder.userId]: 1,
        [am1.userId]: 1,
        [am2.userId]: 1,
        [dm.userId]: 1,
      });
      // Assign and start are not among the eight events.
      expect(await testApp.prisma.notification.count()).toBe(7);
    });

    it('tells the other Asset Managers about a retirement (NOT-A02)', async () => {
      const assetId = await asset();
      const current = await am1.agent.get(`${ASSETS}/${assetId}`);

      const response = await am1.agent.post(`${ASSETS}/${assetId}/retirement`).send({
        reason: 'End of life',
        retirementDate: today(),
        expectedUpdatedAt: (current.body as { updatedAt: string }).updatedAt,
      });

      expect(response.status).toBe(201);
      expect(await received('ASSET_RETIRED')).toEqual({ [am2.userId]: 1 });
    });

    it('skips an employee with no user account or department (NOT-A04)', async () => {
      const unlinked = await testApp.prisma.employee.create({
        data: {
          employeeCode: 'E-UNLINKED',
          fullName: 'Synthetic unlinked',
          email: 'unlinked@example.test',
        },
      });

      await allocate(await asset(), { agent: holder.agent, userId: '', employeeId: unlinked.id });

      expect(await received('ASSET_ALLOCATED')).toEqual({ [am2.userId]: 1 });
    });

    it('writes nothing when the event is refused (NOT-A03)', async () => {
      const assetId = await asset();
      await allocate(assetId);
      await clear();

      const again = await am1.agent.post(ASSIGNMENTS).send({
        assetId,
        employeeId: receiver.employeeId,
        allocatedOn: today(),
        condition: 'good',
      });

      expect(again.status).toBe(409);
      expect(await testApp.prisma.notification.count()).toBe(0);
    });
  });

  describe('expiry job', () => {
    const expiry = (): ExpiryNotificationsUseCase => testApp.app.get(ExpiryNotificationsUseCase);

    async function contract(assetId: string, reference: string, start: string, end: string) {
      const response = await am1.agent.post(`${ASSETS}/${assetId}/amc-contracts`).send({
        vendor: 'Synthetic Service Co',
        contractReference: reference,
        startDate: start,
        endDate: end,
        cost: '100.00',
        notes: null,
      });
      expect([response.status, response.body]).toEqual([201, expect.anything()]);
    }

    async function setUp(): Promise<{ warrantyAsset: string; dueContractAsset: string }> {
      // 45 days left: the 60-day reminder.
      const warrantyAsset = await asset({
        warrantyStartDate: '2026-01-01',
        warrantyEndDate: '2027-02-24',
      });
      // 120 days left: outside every interval.
      await asset({ warrantyStartDate: '2026-01-01', warrantyEndDate: '2027-05-10' });
      // In the window, but retired.
      const retiring = await asset({
        warrantyStartDate: '2026-01-01',
        warrantyEndDate: '2027-01-20',
      });
      const current = await am1.agent.get(`${ASSETS}/${retiring}`);
      expect(
        (
          await am1.agent.post(`${ASSETS}/${retiring}/retirement`).send({
            reason: 'End of life',
            retirementDate: today(),
            expectedUpdatedAt: (current.body as { updatedAt: string }).updatedAt,
          })
        ).status,
      ).toBe(201);
      // An older contract in the window, renewed by a later one outside it.
      const renewed = await asset();
      await contract(renewed, 'AMC-OLD', '2026-01-01', '2027-01-30');
      await contract(renewed, 'AMC-NEW', '2027-01-31', '2028-01-30');
      // Ends on the run day: the 0-day reminder.
      const dueContractAsset = await asset();
      await contract(dueContractAsset, 'AMC-DUE', '2026-01-01', RUN_DAY);
      await clear();
      return { warrantyAsset, dueContractAsset };
    }

    it('reads the organization time zone for its schedule', async () => {
      expect(await expiry().timeZone()).toBe('UTC');
    });

    it('alerts only active Asset Managers, for in-window, non-retired, latest items (NOT-A05)', async () => {
      const { warrantyAsset, dueContractAsset } = await setUp();

      expect(await expiry().run(RUN_DAY)).toBe(4);

      const rows = await testApp.prisma.notification.findMany({
        orderBy: [{ type: 'asc' }, { recipientId: 'asc' }],
      });
      expect(new Set(rows.map((row) => row.recipientId))).toEqual(
        new Set([am1.userId, am2.userId]),
      );
      const warranty = rows.filter((row) => row.type === 'WARRANTY_EXPIRY');
      const amc = rows.filter((row) => row.type === 'AMC_EXPIRY');
      expect(warranty.map((row) => row.assetId)).toEqual([warrantyAsset, warrantyAsset]);
      expect(warranty[0]?.message).toContain('ends on 2027-02-24 (60-day reminder)');
      expect(amc.map((row) => row.assetId)).toEqual([dueContractAsset, dueContractAsset]);
      expect(amc[0]?.entityType).toBe('amc_contract');
      expect(amc[0]?.message).toContain('ends today');
    });

    it('adds nothing on a second run the same day; a renewed end date alerts again (NOT-A06)', async () => {
      const { warrantyAsset } = await setUp();
      await expiry().run(RUN_DAY);

      expect(await expiry().run(RUN_DAY)).toBe(0);
      await testApp.prisma.asset.update({
        where: { id: warrantyAsset },
        data: { warrantyEndDate: new Date('2027-02-20T00:00:00.000Z') },
      });
      expect(await expiry().run(RUN_DAY)).toBe(2);
      expect(await testApp.prisma.notification.count()).toBe(6);
    });

    it('alerts once per open licence in the window, again after a renewal (LIC-1)', async () => {
      const license = async (name: string, expiryDate: string | null, isClosed = false) =>
        testApp.prisma.softwareLicense.create({
          data: {
            name,
            type: expiryDate === null ? 'PERPETUAL' : 'SUBSCRIPTION',
            totalSeats: 1,
            expiryDate: expiryDate === null ? null : new Date(expiryDate),
            isClosed,
            createdById: am1.userId,
          },
        });
      const due = await license('Office Suite', '2027-02-24');
      await license('Closed', '2027-02-24', true);
      await license('Perpetual', null);
      await license('Expired', '2027-01-09');
      await license('Later', '2027-05-10');
      await clear();

      expect(await expiry().run(RUN_DAY)).toBe(2);
      expect(await expiry().run(RUN_DAY)).toBe(0);
      const rows = await testApp.prisma.notification.findMany();
      expect(new Set(rows.map((row) => row.recipientId))).toEqual(
        new Set([am1.userId, am2.userId]),
      );
      expect(rows[0]).toMatchObject({
        type: 'LICENSE_EXPIRY',
        assetId: null,
        entityType: 'software_license',
        entityId: due.id,
        message: 'The licence Office Suite ends on 2027-02-24 (60-day reminder).',
      });

      await testApp.prisma.softwareLicense.update({
        where: { id: due.id },
        data: { expiryDate: new Date('2027-02-20') },
      });
      expect(await expiry().run(RUN_DAY)).toBe(2);
    });
  });

  describe('reading your notifications', () => {
    async function three(): Promise<void> {
      for (let index = 0; index < 3; index += 1) {
        await allocate(await asset());
      }
    }

    it('lists only your own, newest first, filtered and paged, with an unread count (NOT-A07, NOT-S01)', async () => {
      await three();

      const all = await holder.agent.get(PATH);
      expect(all.status).toBe(200);
      const page = all.body as NoticePage;
      expect(page.totalItems).toBe(3);
      expect(page.items.every((item) => item.type === 'asset_allocated')).toBe(true);
      const times = page.items.map((item) => item.createdAt);
      expect(times).toEqual([...times].sort().reverse());
      expect((await holder.agent.get(`${PATH}?pageSize=1&page=2`)).body).toMatchObject({
        page: 2,
        pageSize: 1,
        totalItems: 3,
        totalPages: 3,
      });
      expect((await holder.agent.get(`${PATH}/unread-count`)).body).toEqual({ count: 3 });
      const others = (await testApp.prisma.notification.findMany()).filter(
        (row) => row.recipientId !== holder.userId,
      );
      expect(page.items.map((item) => item.id)).not.toEqual(
        expect.arrayContaining(others.map((row) => row.id)),
      );
      expect(((await receiver.agent.get(PATH)).body as NoticePage).totalItems).toBe(0);
    });

    it('marks one read once, and all read (NOT-A08)', async () => {
      await three();
      const first = ((await holder.agent.get(PATH)).body as NoticePage).items[0];
      expect(first).toBeDefined();
      const id = first?.id ?? UNKNOWN;

      const once = await holder.agent.patch(`${PATH}/${id}/read`);
      const twice = await holder.agent.patch(`${PATH}/${id}/read`);

      expect(once.status).toBe(200);
      expect((once.body as Notice).readAt).not.toBeNull();
      expect((twice.body as Notice).readAt).toBe((once.body as Notice).readAt);
      expect((await holder.agent.get(`${PATH}?status=unread`)).body).toMatchObject({
        totalItems: 2,
      });
      expect((await holder.agent.get(`${PATH}?status=read`)).body).toMatchObject({
        totalItems: 1,
      });
      expect((await holder.agent.patch(`${PATH}/read-all`)).body).toEqual({ count: 2 });
      expect((await holder.agent.get(`${PATH}/unread-count`)).body).toEqual({ count: 0 });
    });
  });

  describe('security', () => {
    it("answers 404 for another user's notification and changes nothing (NOT-S02)", async () => {
      await allocate(await asset());
      const theirs = await testApp.prisma.notification.findFirstOrThrow({
        where: { recipientId: am2.userId },
      });

      expect((await holder.agent.patch(`${PATH}/${theirs.id}/read`)).status).toBe(404);
      expect((await holder.agent.patch(`${PATH}/${UNKNOWN}/read`)).status).toBe(404);
      expect((await holder.agent.patch(`${PATH}/not-a-uuid/read`)).status).toBe(400);
      expect(
        (await testApp.prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } })).readAt,
      ).toBeNull();
    });

    it('lets every role read its own notifications', async () => {
      const statuses: [string, number, unknown][] = [];
      for (const [name, who] of Object.entries({ admin, am1, dm, tech, holder })) {
        const response = await who.agent.get(PATH);
        statuses.push([name, response.status, response.status === 200 ? null : response.body]);
      }
      expect(statuses).toEqual(
        ['admin', 'am1', 'dm', 'tech', 'holder'].map((name) => [name, 200, null]),
      );
    });

    it('refuses anonymous callers, a pending password change and a cross-origin write (NOT-S03)', async () => {
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['employee'],
        mustChangePassword: true,
      });
      const pending = await signIn(testApp.server, 'pending@example.test');

      expect((await request(testApp.server).get(PATH)).status).toBe(401);
      expect((await pending.get(PATH)).status).toBe(403);
      expect(
        (await holder.agent.patch(`${PATH}/read-all`).set('Origin', 'https://evil.example')).status,
      ).toBe(403);
    });

    it('rejects unknown query fields, a bad status and an oversized page (NOT-S04)', async () => {
      for (const query of ['?role=admin', '?status=everything', '?pageSize=1000']) {
        const response = await holder.agent.get(`${PATH}${query}`);
        expect([query, response.status, (response.body as { code: string }).code]).toEqual([
          query,
          400,
          'VALIDATION_FAILED',
        ]);
      }
    });

    it('keeps names and free text out of the notification and does not audit reading (NOT-S05)', async () => {
      const { assetId } = await held();
      await holder.agent
        .post(MAINTENANCE)
        .send({ assetId, issueDescription: 'Private issue text', priority: 'low' });
      const before = await testApp.prisma.auditLog.count();

      await am1.agent.get(PATH);
      const mine = (await am1.agent.get(PATH)).body as NoticePage;
      await am1.agent.patch(`${PATH}/read-all`);

      expect(await testApp.prisma.auditLog.count()).toBe(before);
      const texts = (await testApp.prisma.notification.findMany()).map(
        (row) => `${row.title} ${row.message}`,
      );
      expect(mine.items.length).toBeGreaterThan(0);
      for (const text of texts) {
        expect(text).toContain('Synthetic monitor');
        expect(text).not.toContain('Synthetic holder');
        expect(text).not.toContain('Private issue text');
      }
    });
  });

  describe('database constraints', () => {
    async function row(changes: Record<string, unknown> = {}) {
      return testApp.prisma.notification.create({
        data: {
          recipientId: holder.userId,
          type: 'ASSET_ALLOCATED',
          title: 'Synthetic title',
          message: 'Synthetic message',
          ...changes,
        },
      });
    }

    it('refuses the same de-duplication key twice for one recipient (NOT-D01)', async () => {
      await row({ dedupeKey: 'key-1' });
      await expect(row({ dedupeKey: 'key-1' })).rejects.toThrow();
      await expect(row({ dedupeKey: 'key-1', recipientId: am1.userId })).resolves.toBeDefined();
    });

    it('stores several rows without a key, listed without a record to open (NOT-D02)', async () => {
      await row();
      await row();
      expect(await testApp.prisma.notification.count()).toBe(2);
      const page = (await holder.agent.get(PATH)).body as NoticePage;
      expect(page.items.map((item) => [item.entityType, item.entityId, item.assetId])).toEqual([
        [null, null, null],
        [null, null, null],
      ]);
    });

    it('refuses an empty title, a read time before creation and an entity without an id (NOT-D03)', async () => {
      await expect(row({ title: '' })).rejects.toThrow();
      await expect(
        row({
          createdAt: new Date('2027-01-02T00:00:00Z'),
          readAt: new Date('2027-01-01T00:00:00Z'),
        }),
      ).rejects.toThrow();
      await expect(row({ entityType: 'assignment' })).rejects.toThrow();
    });
  });
});
