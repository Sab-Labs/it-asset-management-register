import type TestAgent from 'supertest/lib/agent';
import request from 'supertest';
import { todayInTimeZone } from '../src/assignments/assignment-rules';
import { addDays } from '../src/warranty/warranty-rules';
import {
  createTestApp,
  createTestUser,
  resetDatabase,
  signIn,
  WEB_ORIGIN,
} from './support/test-app';
import type { TestApp } from './support/test-app';

const LICENSES = '/api/v1/software-licenses';
const MINE = '/api/v1/me/software-licenses';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const KEY_REFERENCE = 'Synthetic vault entry 7';
const NOTES = 'Synthetic renewal note';

interface License {
  id: string;
  name: string;
  totalSeats: number;
  usedSeats: number;
  isClosed: boolean;
  state: string;
  updatedAt: string;
}

interface Seat {
  id: string;
  employee: { id: string; employeeCode: string; fullName: string };
  assignedAt: string;
  releasedAt: string | null;
}

interface Page<T> {
  items: T[];
  totalItems: number;
}

const FULL = {
  name: 'Office Suite',
  publisher: 'Contoso',
  vendor: 'Synthetic Reseller',
  type: 'subscription',
  totalSeats: 2,
  startDate: '2026-01-01',
  expiryDate: '2030-12-31',
  cost: '12000',
  invoiceNumber: 'INV-77',
  keyReference: KEY_REFERENCE,
  notes: NOTES,
};

describe('software licence endpoints (LIC-1, LIC-2)', () => {
  let testApp: TestApp;
  let agents: Record<string, TestAgent>;
  let admin: TestAgent;
  let manager: TestAgent;
  let support: TestAgent;
  let employeeCount = 0;
  const today = (timeZone = 'UTC'): string => todayInTimeZone(timeZone, new Date());

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    agents = {};
    for (const role of [
      'super_admin',
      'asset_manager',
      'it_support',
      'department_manager',
      'employee',
    ]) {
      const email = `${role.replace('_', '-')}@example.test`;
      await createTestUser(testApp.prisma, { email, roleCodes: [role] });
      agents[role] = await signIn(testApp.server, email);
    }
    admin = agent('super_admin');
    manager = agent('asset_manager');
    support = agent('it_support');
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  function agent(role: string): TestAgent {
    const found = agents[role];
    if (found === undefined) throw new Error(`No agent for ${role}`);
    return found;
  }

  async function license(changes: Record<string, unknown> = {}): Promise<License> {
    const response = await manager
      .post(LICENSES)
      .set('Origin', WEB_ORIGIN)
      .send({ ...FULL, ...changes });
    expect(response.status).toBe(201);
    return response.body as License;
  }

  async function employee(userEmail?: string): Promise<string> {
    employeeCount += 1;
    const user =
      userEmail === undefined
        ? null
        : await testApp.prisma.user.findUniqueOrThrow({ where: { email: userEmail } });
    const created = await testApp.prisma.employee.create({
      data: {
        employeeCode: `LIC-${String(employeeCount)}`,
        fullName: `Test Holder ${String(employeeCount)}`,
        email: `holder-${String(employeeCount)}@example.test`,
        userId: user?.id ?? null,
      },
    });
    return created.id;
  }

  const assign = (id: string, employeeId: string, by = manager) =>
    by.post(`${LICENSES}/${id}/seats`).set('Origin', WEB_ORIGIN).send({ employeeId });
  const release = (id: string, seatId: string, by = manager) =>
    by.post(`${LICENSES}/${id}/seats/${seatId}/release`).set('Origin', WEB_ORIGIN).send();
  const edit = (id: string, body: object, by = manager) =>
    by.patch(`${LICENSES}/${id}`).set('Origin', WEB_ORIGIN).send(body);
  const setClosed = (item: License, isClosed: boolean, by = manager) =>
    by
      .patch(`${LICENSES}/${item.id}/status`)
      .set('Origin', WEB_ORIGIN)
      .send({ isClosed, expectedUpdatedAt: item.updatedAt });
  const read = async (id: string): Promise<License> =>
    (await manager.get(`${LICENSES}/${id}`)).body as License;
  const audits = (action: string) =>
    testApp.prisma.auditLog.findMany({ where: { action, outcome: 'SUCCESS' } });

  describe('access', () => {
    it('lets managers and IT Support read, and refuses everyone else', async () => {
      const { id } = await license();
      for (const path of [LICENSES, `${LICENSES}/${id}`, `${LICENSES}/${id}/seats`]) {
        for (const role of ['super_admin', 'asset_manager', 'it_support']) {
          expect((await agent(role).get(path)).status).toBe(200);
        }
        for (const role of ['department_manager', 'employee']) {
          expect((await agent(role).get(path)).status).toBe(403);
        }
        expect((await request(testApp.server).get(path)).status).toBe(401);
      }
    });

    it('lets only Super Admin and Asset Manager write', async () => {
      const item = await license();
      const holder = await employee();
      const seat = (await assign(item.id, holder)).body as Seat;
      const body = { ...FULL, expectedUpdatedAt: item.updatedAt };
      for (const role of ['it_support', 'department_manager', 'employee']) {
        const by = agent(role);
        const responses = [
          await by.post(LICENSES).set('Origin', WEB_ORIGIN).send(FULL),
          await edit(item.id, body, by),
          await setClosed(item, true, by),
          await assign(item.id, holder, by),
          await release(item.id, seat.id, by),
        ];
        expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403, 403]);
      }
      expect((await admin.post(LICENSES).set('Origin', WEB_ORIGIN).send(FULL)).status).toBe(201);
      expect((await release(item.id, seat.id, admin)).status).toBe(200);
    });
  });

  describe('create', () => {
    it('stores every field and returns the state and seat count', async () => {
      const created = await license();

      expect(created).toMatchObject({
        ...FULL,
        cost: '12000.00',
        usedSeats: 0,
        isClosed: false,
        state: 'active',
      });
      expect(await read(created.id)).toEqual(created);
    });

    it('stores blank or missing optional text as null', async () => {
      const response = await manager.post(LICENSES).set('Origin', WEB_ORIGIN).send({
        name: ' Backup Tool ',
        type: 'perpetual',
        totalSeats: 1,
        vendor: '  ',
      });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        name: 'Backup Tool',
        vendor: null,
        publisher: null,
        startDate: null,
        expiryDate: null,
        cost: null,
        keyReference: null,
        state: 'active',
      });
    });

    it.each([
      ['no name', { name: ' ' }],
      ['0 seats', { totalSeats: 0 }],
      ['100,001 seats', { totalSeats: 100_001 }],
      ['part of a seat', { totalSeats: 1.5 }],
      ['a negative cost', { cost: '-1' }],
      ['an unknown type', { type: 'trial' }],
      ['an impossible date', { expiryDate: '2027-02-30' }],
      ['an unknown field', { licenseKey: 'x' }],
      ['a subscription without an expiry', { expiryDate: null }],
      ['an expiry before the start', { expiryDate: '2025-12-31' }],
    ])('refuses %s', async (_label, changes) => {
      const response = await manager
        .post(LICENSES)
        .set('Origin', WEB_ORIGIN)
        .send({ ...FULL, ...changes });

      expect(response.status).toBe(400);
      expect(await testApp.prisma.softwareLicense.count()).toBe(0);
    });
  });

  describe('list', () => {
    const names = async (query: string): Promise<string[]> => {
      const response = await support.get(`${LICENSES}?${query}`);
      expect(response.status).toBe(200);
      return (response.body as Page<License>).items.map((item) => item.name);
    };

    it('searches name, publisher and vendor, treating % as text, in name order', async () => {
      await license({ name: 'Zeta', publisher: 'Fabrikam' });
      await license({ name: 'Alpha 50%', vendor: 'Fabrikam Shop' });
      await license({ name: 'Beta', publisher: null, vendor: null });

      expect(await names('')).toEqual(['Alpha 50%', 'Beta', 'Zeta']);
      expect(await names('search=fabrikam')).toEqual(['Alpha 50%', 'Zeta']);
      expect(await names('search=%25')).toEqual(['Alpha 50%']);
      expect((await support.get(`${LICENSES}?pageSize=101`)).status).toBe(400);
    });

    it('filters by type and by each state', async () => {
      await license({ name: 'Active' });
      await license({ name: 'Expiring', expiryDate: addDays(today(), 90) });
      await license({ name: 'Expired', expiryDate: addDays(today(), -1), startDate: null });
      await license({ name: 'Perpetual', type: 'perpetual', expiryDate: null });
      expect((await setClosed(await license({ name: 'Closed' }), true)).status).toBe(200);

      expect(await names('type=perpetual')).toEqual(['Perpetual']);
      expect(await names('state=active')).toEqual(['Active', 'Perpetual']);
      expect(await names('state=expiring')).toEqual(['Expiring']);
      expect(await names('state=expired')).toEqual(['Expired']);
      expect(await names('state=closed')).toEqual(['Closed']);
      expect((await support.get(`${LICENSES}?state=lost`)).status).toBe(400);
    });
  });

  describe('edit, close and reopen', () => {
    it('replaces every field, and refuses an omitted one', async () => {
      const item = await license();
      const missing = await edit(item.id, {
        ...FULL,
        // JSON leaves an undefined field out.
        vendor: undefined,
        expectedUpdatedAt: item.updatedAt,
      });
      const saved = await edit(item.id, {
        ...FULL,
        name: 'Office Suite Plus',
        notes: null,
        expectedUpdatedAt: item.updatedAt,
      });

      expect(missing.status).toBe(400);
      expect(saved.status).toBe(200);
      expect(saved.body).toMatchObject({ name: 'Office Suite Plus', notes: null });
    });

    it('refuses a stale copy, a closed licence and an unknown one', async () => {
      const item = await license();
      const body = { ...FULL, name: 'New', expectedUpdatedAt: '2026-01-01T00:00:00.000Z' };
      expect((await edit(item.id, body)).body).toMatchObject({ code: 'STALE_UPDATE' });
      expect((await edit(UNKNOWN, body)).status).toBe(404);

      const closed = (await setClosed(item, true)).body as License;
      const refused = await edit(item.id, { ...body, expectedUpdatedAt: closed.updatedAt });
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'LICENSE_CLOSED' });
    });

    it('closes and reopens, writing nothing when the status is already right', async () => {
      const closed = (await setClosed(await license(), true)).body as License;
      expect(closed).toMatchObject({ isClosed: true, state: 'closed' });
      expect((await setClosed(closed, true)).status).toBe(200);
      const reopened = (await setClosed(closed, false)).body as License;
      expect(reopened).toMatchObject({ isClosed: false, state: 'active' });

      expect(await audits('license.close')).toHaveLength(1);
      expect(await audits('license.reopen')).toHaveLength(1);
    });

    it('audits which fields changed, never their values', async () => {
      const item = await license();
      await edit(item.id, {
        ...FULL,
        keyReference: 'Another synthetic entry',
        notes: null,
        cost: '999.50',
        expectedUpdatedAt: item.updatedAt,
      });

      expect(await audits('license.create')).toHaveLength(1);
      const [update] = await audits('license.update');
      expect(update).toMatchObject({
        entityType: 'software_license',
        entityId: item.id,
        metadata: { changedFields: ['cost', 'keyReference', 'notes'] },
      });
      const rows = await testApp.prisma.auditLog.findMany({
        where: { entityType: 'software_license' },
      });
      const text = JSON.stringify(rows);
      for (const value of [KEY_REFERENCE, 'Another synthetic', NOTES, '999.5', '12000', 'INV-77']) {
        expect(text).not.toContain(value);
      }
    });
  });

  describe('seats', () => {
    it('assigns up to the limit and shows who holds a seat', async () => {
      const { id } = await license({ totalSeats: 1 });
      const [first, second] = [await employee(), await employee()];

      const assigned = await assign(id, first);
      expect(assigned.status).toBe(201);
      expect(assigned.body).toMatchObject({ employee: { id: first }, releasedAt: null });
      expect(await read(id)).toMatchObject({ usedSeats: 1 });

      const full = await assign(id, second);
      expect(full.status).toBe(409);
      expect(full.body).toMatchObject({ code: 'NO_SEATS_FREE' });
      const seats = (await support.get(`${LICENSES}/${id}/seats`)).body as Page<Seat>;
      expect(seats.items.map((seat) => seat.employee.id)).toEqual([first]);
    });

    it('refuses an expired or closed licence, a repeat, and an inactive or unknown employee', async () => {
      const holder = await employee();
      const inactive = await employee();
      await testApp.prisma.employee.update({
        where: { id: inactive },
        data: { employmentStatus: 'INACTIVE' },
      });
      const open = await license();
      const expired = await license({ expiryDate: addDays(today(), -1), startDate: null });
      const closed = await license();
      await setClosed(closed, true);
      await assign(open.id, holder);

      const code = async (id: string, employeeId: string): Promise<unknown> => {
        const response = await assign(id, employeeId);
        return [response.status, (response.body as { code: string }).code];
      };
      expect(await code(open.id, holder)).toEqual([409, 'SEAT_ALREADY_HELD']);
      expect(await code(open.id, inactive)).toEqual([409, 'EMPLOYEE_INACTIVE']);
      expect(await code(open.id, UNKNOWN)).toEqual([400, 'INVALID_EMPLOYEE']);
      expect(await code(expired.id, holder)).toEqual([409, 'LICENSE_EXPIRED']);
      expect(await code(closed.id, holder)).toEqual([409, 'LICENSE_CLOSED']);
      expect(await code(UNKNOWN, holder)).toEqual([404, 'NOT_FOUND']);
    });

    it('refuses a seat for the person assigning it (SOD-1)', async () => {
      const { id } = await license();
      const self = await employee('asset-manager@example.test');

      const refused = await assign(id, self);

      expect(refused.status).toBe(403);
      expect(refused.body).toMatchObject({ code: 'SELF_ALLOCATION' });
      expect((await assign(id, self, admin)).status).toBe(201);
    });

    it("still assigns on the expiry day in the organization's time zone", async () => {
      const timeZone = 'Pacific/Kiritimati';
      await testApp.prisma.organizationSettings.update({ where: { id: 1 }, data: { timeZone } });
      const last = await license({ expiryDate: today(timeZone), startDate: null });
      const past = await license({ expiryDate: addDays(today(timeZone), -1), startDate: null });

      expect((await assign(last.id, await employee())).status).toBe(201);
      expect((await assign(past.id, await employee())).status).toBe(409);
    });

    it('gives the last seat to only one of two simultaneous requests', async () => {
      const { id } = await license({ totalSeats: 1 });
      const [first, second] = [await employee(), await employee()];

      const responses = await Promise.all([assign(id, first), assign(id, second, admin)]);

      expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
      expect(await testApp.prisma.softwareLicenseSeat.count()).toBe(1);
    });

    it('gives two simultaneous releases one success and one clear refusal', async () => {
      const { id } = await license();
      const seat = (await assign(id, await employee())).body as Seat;

      const responses = await Promise.all([release(id, seat.id), release(id, seat.id)]);

      const refused = responses.filter((response) => response.status !== 200);
      expect(refused.map((response) => response.body as unknown)).toEqual([
        expect.objectContaining({ code: 'SEAT_ALREADY_RELEASED' }),
      ]);
      expect(await audits('license.seat.release')).toHaveLength(1);
    });

    it('releases once, keeps the history and allows the employee back', async () => {
      const { id } = await license();
      const other = await license();
      const holder = await employee();
      const seat = (await assign(id, holder)).body as Seat;

      expect((await release(other.id, seat.id)).status).toBe(404);
      const released = await release(id, seat.id);
      expect(released.status).toBe(200);
      expect((released.body as Seat).releasedAt).not.toBeNull();
      const again = await release(id, seat.id);
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'SEAT_ALREADY_RELEASED' });
      expect((await assign(id, holder)).status).toBe(201);

      const past = (await manager.get(`${LICENSES}/${id}/seats?status=past`)).body as Page<Seat>;
      expect(past.items.map((item) => item.id)).toEqual([seat.id]);
      expect(await audits('license.seat.assign')).toHaveLength(2);
      const releases = await audits('license.seat.release');
      expect(releases).toHaveLength(1);
      expect(releases[0]).toMatchObject({
        entityId: id,
        metadata: { seatId: seat.id, employeeId: holder },
      });
    });

    it('releases a seat on an expired licence', async () => {
      const { id } = await license();
      const seat = (await assign(id, await employee())).body as Seat;
      await testApp.prisma.softwareLicense.update({
        where: { id },
        data: { startDate: null, expiryDate: new Date(addDays(today(), -1)) },
      });

      expect((await release(id, seat.id)).status).toBe(200);
    });

    it('will not close a licence, or cut its seats, below the seats in use', async () => {
      const item = await license();
      await assign(item.id, await employee());
      await assign(item.id, await employee());

      const cut = await edit(item.id, {
        ...FULL,
        totalSeats: 1,
        expectedUpdatedAt: item.updatedAt,
      });
      const closed = await setClosed(item, true);

      expect([cut.status, closed.status]).toEqual([409, 409]);
      expect(cut.body).toMatchObject({ code: 'SEATS_IN_USE' });
      expect(closed.body).toMatchObject({ code: 'SEATS_IN_USE' });
    });
  });

  describe('my licences', () => {
    it('shows only my current seats, without cost, invoice, key reference or notes', async () => {
      const self = await employee('employee@example.test');
      const mine = await license({ name: 'Mine' });
      const former = await license({ name: 'Former' });
      await license({ name: 'Not mine' });
      await assign(mine.id, self);
      await assign(mine.id, await employee());
      const seat = (await assign(former.id, self)).body as Seat;
      await release(former.id, seat.id);

      const response = await agent('employee').get(MINE);

      expect(response.status).toBe(200);
      const { items } = response.body as Page<Record<string, unknown>>;
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({
        id: mine.id,
        name: 'Mine',
        publisher: 'Contoso',
        type: 'subscription',
        expiryDate: '2030-12-31',
        state: 'active',
        assignedAt: expect.any(String) as string,
      });
    });

    it('refuses an account without an employee record, and a signed-out caller', async () => {
      expect((await agent('employee').get(MINE)).status).toBe(403);
      expect((await request(testApp.server).get(MINE)).status).toBe(401);
    });
  });

  it('keeps an employee active while they hold a seat', async () => {
    const holder = await employee();
    const { id } = await license();
    const seat = (await assign(id, holder)).body as Seat;
    const deactivate = async () => {
      const { updatedAt } = await testApp.prisma.employee.findUniqueOrThrow({
        where: { id: holder },
      });
      return admin
        .patch(`/api/v1/employees/${holder}/status`)
        .set('Origin', WEB_ORIGIN)
        .send({ isActive: false, expectedUpdatedAt: updatedAt.toISOString() });
    };

    const refused = await deactivate();
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'EMPLOYEE_HOLDS_LICENSES' });
    await release(id, seat.id);
    expect((await deactivate()).status).toBe(200);
  });
});
