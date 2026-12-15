import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { todayInTimeZone } from '../src/assignments/assignment-rules';
import { procurementMonths } from '../src/dashboard/dashboard-rules';
import type { AssetCondition, AssetStatus, MaintenanceStatus } from '../src/generated/prisma/enums';
import { addDays } from '../src/warranty/warranty-rules';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const PATH = '/api/v1/dashboard';

interface Group {
  id: string | null;
  name: string | null;
  count: number;
}

interface Dashboard {
  scope: string;
  asOf: string;
  currency: string;
  summary: Record<string, number>;
  statusOverview: { status: string; count: number }[];
  byCategory: Group[];
  byDepartment: Group[];
  byLocation: Group[];
  warranty: Record<string, number>;
  procurement: {
    months: { month: string; count: number; totalCost: string | null }[];
    withoutPurchaseDate: number;
    costIncluded: boolean;
  };
  maintenance: {
    open: number;
    assigned: number;
    inProgress: number;
    pendingParts: number;
    assignedToMe: number | null;
  } | null;
}

interface Caller {
  agent: TestAgent;
  userId: string;
  employeeId: string | undefined;
}

const toDate = (value: string): Date => new Date(`${value}T00:00:00Z`);

describe('dashboard', () => {
  let testApp: TestApp;
  let itDept: string;
  let hr: string;
  let hq: string;
  let catA: string;
  let catB: string;
  let am: Caller;
  let admin: Caller;
  let tech: Caller;
  let dm: Caller;
  let holder: Caller;
  let other: Caller;
  let today: string;
  let months: string[];
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    testApp = await createTestApp();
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

  interface AssetSpec {
    status: AssetStatus;
    condition: AssetCondition;
    categoryId: string;
    departmentId?: string;
    locationId?: string;
    warrantyEnd?: string;
    purchaseDate?: string;
    cost?: string;
  }

  async function asset(key: string, spec: AssetSpec): Promise<string> {
    const created = await testApp.prisma.asset.create({
      data: {
        assetTag: `DSH-${key}`,
        name: `Synthetic ${key}`,
        categoryId: spec.categoryId,
        condition: spec.condition,
        status: spec.status,
        departmentId: spec.departmentId ?? null,
        locationId: spec.locationId ?? null,
        warrantyEndDate: spec.warrantyEnd === undefined ? null : toDate(spec.warrantyEnd),
        purchaseDate: spec.purchaseDate === undefined ? null : toDate(spec.purchaseDate),
        purchaseCost: spec.cost ?? null,
        createdById: am.userId,
      },
    });
    ids[key] = created.id;
    return created.id;
  }

  async function ticket(
    assetId: string,
    status: MaintenanceStatus,
    raisedById: string,
    assignedToId: string | null,
  ): Promise<void> {
    const started = status === 'IN_PROGRESS' || status === 'PENDING_PARTS';
    await testApp.prisma.assetMaintenanceRequest.create({
      data: {
        assetId,
        issueDescription: 'Synthetic fault',
        priority: 'MEDIUM',
        status,
        raisedById,
        assignedToId,
        startDate: started ? toDate(today) : null,
        priorAssetStatus: started ? 'AVAILABLE' : null,
        cancelReason: status === 'CANCELLED' ? 'Synthetic reason' : null,
      },
    });
  }

  async function dashboard(who: Caller): Promise<Dashboard> {
    const response = await who.agent.get(PATH);
    expect(response.status).toBe(200);
    return response.body as Dashboard;
  }

  /**
   * Eight assets, one in every status, with known departments, locations, warranty ends and
   * purchases relative to today. The figures every test expects are derived in the comments.
   */
  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    today = todayInTimeZone('UTC', new Date());
    months = procurementMonths(today);
    itDept = (await testApp.prisma.department.create({ data: { code: 'IT', name: 'IT' } })).id;
    hr = (await testApp.prisma.department.create({ data: { code: 'HR', name: 'HR' } })).id;
    hq = (await testApp.prisma.location.create({ data: { code: 'HQ', name: 'Head office' } })).id;
    catA = (await testApp.prisma.assetCategory.create({ data: { code: 'DASHA', name: 'Alpha' } }))
      .id;
    catB = (await testApp.prisma.assetCategory.create({ data: { code: 'DASHB', name: 'Beta' } }))
      .id;
    am = await caller('am@example.test', 'asset_manager', undefined);
    admin = await caller('admin2@example.test', 'super_admin', undefined);
    tech = await caller('tech@example.test', 'it_support', itDept);
    dm = await caller('dm@example.test', 'department_manager', itDept);
    holder = await caller('holder@example.test', 'employee', itDept);
    other = await caller('other@example.test', 'employee', hr);

    const firstMonth = `${months[0] ?? ''}-15`;
    const beforeWindow = addDays(`${months[0] ?? ''}-01`, -1);
    await asset('a1', {
      status: 'AVAILABLE',
      condition: 'GOOD',
      categoryId: catA,
      departmentId: itDept,
      locationId: hq,
      warrantyEnd: addDays(today, 30),
      purchaseDate: today,
      cost: '100.10',
    });
    await asset('a2', {
      status: 'AVAILABLE',
      condition: 'DAMAGED',
      categoryId: catA,
      departmentId: hr,
      warrantyEnd: addDays(today, -1),
      purchaseDate: today,
      cost: '0.20',
    });
    const a3 = await asset('a3', {
      status: 'ASSIGNED',
      condition: 'GOOD',
      categoryId: catB,
      departmentId: hr,
      locationId: hq,
      warrantyEnd: addDays(today, 90),
      purchaseDate: firstMonth,
      cost: '50.00',
    });
    await asset('a4', {
      status: 'MAINTENANCE',
      condition: 'FAIR',
      categoryId: catB,
      departmentId: itDept,
      warrantyEnd: addDays(today, 91),
    });
    await asset('a5', {
      status: 'LOST',
      condition: 'GOOD',
      categoryId: catA,
      departmentId: hr,
      purchaseDate: beforeWindow,
      cost: '10.00',
    });
    await asset('a6', {
      status: 'RETIRED',
      condition: 'DAMAGED',
      categoryId: catA,
      departmentId: itDept,
      warrantyEnd: addDays(today, -100),
      purchaseDate: today,
      cost: '5.00',
    });
    await asset('a7', {
      status: 'RESERVED',
      condition: 'NEW',
      categoryId: catB,
      locationId: hq,
      warrantyEnd: today,
      purchaseDate: addDays(today, 40),
    });
    await asset('a8', {
      status: 'PENDING_INSPECTION',
      condition: 'GOOD',
      categoryId: catA,
      departmentId: itDept,
      warrantyEnd: addDays(today, 60),
    });
    // a3 belongs to HR but is held by an IT employee, so the IT department sees it (ALC-6).
    await testApp.prisma.assetAssignment.create({
      data: {
        assetId: a3,
        employeeId: holder.employeeId ?? '',
        status: 'ACTIVE',
        allocatedOn: toDate(today),
        acknowledgedAt: new Date(),
        conditionAtAllocation: 'GOOD',
        allocatedById: am.userId,
      },
    });
    await ticket(ids.a1 ?? '', 'OPEN', holder.userId, null);
    await ticket(ids.a2 ?? '', 'ASSIGNED', am.userId, tech.userId);
    await ticket(a3, 'PENDING_PARTS', am.userId, admin.userId);
    await ticket(ids.a4 ?? '', 'IN_PROGRESS', am.userId, tech.userId);
    await ticket(ids.a8 ?? '', 'CANCELLED', am.userId, null);
  });

  describe('organization-wide figures', () => {
    it('counts every summary figure and status exactly (DSH-A01, DSH-D01)', async () => {
      const body = await dashboard(am);
      expect(body.scope).toBe('organization');
      expect(body.asOf).toBe(today);
      expect(body.currency).toBe('USD');
      expect(body.summary).toEqual({
        total: 8,
        available: 2,
        assigned: 1,
        maintenance: 1,
        retired: 1,
        // a2 is damaged and a5 lost; the damaged a6 is retired, so it is left out.
        lostOrDamaged: 2,
        // a1 (30), a3 (90), a7 (today) and a8 (60); a4 at 91 days is outside.
        warrantyExpiring: 4,
        // a2 ended yesterday; a6 is retired.
        warrantyExpired: 1,
      });
      expect(body.statusOverview).toEqual([
        { status: 'available', count: 2 },
        { status: 'reserved', count: 1 },
        { status: 'assigned', count: 1 },
        { status: 'pending_inspection', count: 1 },
        { status: 'maintenance', count: 1 },
        { status: 'retired', count: 1 },
        { status: 'lost', count: 1 },
      ]);
    });

    it('groups non-retired assets by category, department and location (DSH-A02)', async () => {
      const body = await dashboard(am);
      expect(body.byCategory).toEqual([
        { id: catA, name: 'Alpha', count: 4 },
        { id: catB, name: 'Beta', count: 3 },
      ]);
      expect(body.byDepartment).toEqual([
        { id: hr, name: 'HR', count: 3 },
        { id: itDept, name: 'IT', count: 3 },
        { id: null, name: null, count: 1 },
      ]);
      expect(body.byLocation).toEqual([
        { id: null, name: null, count: 4 },
        { id: hq, name: 'Head office', count: 3 },
      ]);
    });

    it('puts non-retired warranties in their bands (DSH-A03)', async () => {
      const body = await dashboard(am);
      expect(body.warranty).toEqual({
        expired: 1,
        days0To30: 2,
        days31To60: 1,
        days61To90: 1,
        over90: 1,
        notRecorded: 1,
      });
    });

    it('sums 12 months of purchases with their cost (DSH-A04, DSH-D02)', async () => {
      const body = await dashboard(am);
      expect(body.procurement.costIncluded).toBe(true);
      expect(body.procurement.months.map((month) => month.month)).toEqual(months);
      // a1, a2 and the retired a6 this month; a7 is bought in a later month.
      expect(body.procurement.months[11]).toEqual({
        month: months[11],
        count: 3,
        totalCost: '105.30',
      });
      expect(body.procurement.months[0]).toEqual({
        month: months[0],
        count: 1,
        totalCost: '50.00',
      });
      // a5 was bought the day before the window starts.
      expect(body.procurement.months.reduce((sum, month) => sum + month.count, 0)).toBe(4);
      // a4 and a8.
      expect(body.procurement.withoutPurchaseDate).toBe(2);
    });

    it('counts open maintenance requests by status (DSH-A05)', async () => {
      const managers = await dashboard(am);
      expect(managers.maintenance).toEqual({
        open: 1,
        assigned: 1,
        inProgress: 1,
        pendingParts: 1,
        assignedToMe: null,
      });
      const technicians = await dashboard(tech);
      expect(technicians.scope).toBe('organization');
      expect(technicians.maintenance).toEqual({
        open: 1,
        assigned: 1,
        inProgress: 1,
        pendingParts: 1,
        assignedToMe: 2,
      });
    });

    it('returns zeros when there are no assets (DSH-A07)', async () => {
      await testApp.prisma.assetMaintenanceRequest.deleteMany({});
      await testApp.prisma.assetAssignment.deleteMany({});
      await testApp.prisma.asset.deleteMany({});
      const body = await dashboard(am);
      expect(Object.values(body.summary).every((count) => count === 0)).toBe(true);
      expect(body.statusOverview.every((row) => row.count === 0)).toBe(true);
      expect(body.byCategory).toEqual([]);
      expect(body.procurement.months).toHaveLength(12);
      expect(body.procurement.months.every((month) => month.count === 0)).toBe(true);
      expect(body.procurement.withoutPurchaseDate).toBe(0);
    });
  });

  describe('scope and security', () => {
    it('limits a Department Manager to the department and what its people hold (DSH-S01)', async () => {
      const body = await dashboard(dm);
      expect(body.scope).toBe('department');
      // a1, a4, a6, a8 belong to IT; a3 is held by an IT employee.
      expect(body.summary.total).toBe(5);
      expect(body.summary.assigned).toBe(1);
      expect(body.summary.lostOrDamaged).toBe(0);
      expect(body.statusOverview.find((row) => row.status === 'lost')?.count).toBe(0);
      expect(body.byDepartment).toEqual([
        { id: itDept, name: 'IT', count: 3 },
        { id: hr, name: 'HR', count: 1 },
      ]);
      expect(body.warranty.expired).toBe(0);
    });

    it('limits an Employee to the assets they hold (DSH-S01)', async () => {
      const body = await dashboard(holder);
      expect(body.scope).toBe('own');
      expect(body.summary).toEqual({
        total: 1,
        available: 0,
        assigned: 1,
        maintenance: 0,
        retired: 0,
        lostOrDamaged: 0,
        warrantyExpiring: 1,
        warrantyExpired: 0,
      });
      expect((await dashboard(other)).summary.total).toBe(0);
    });

    it('shows no procurement cost below organization-wide scope (DSH-S02)', async () => {
      for (const who of [dm, holder]) {
        const body = await dashboard(who);
        expect(body.procurement.costIncluded).toBe(false);
        expect(body.procurement.months.every((month) => month.totalCost === null)).toBe(true);
      }
      expect((await dashboard(dm)).procurement.months[11]?.count).toBe(2);
    });

    it('refuses an uncertain scope rather than guess (DSH-S03)', async () => {
      const noDepartment = await caller('dm-none@example.test', 'department_manager', undefined);
      const noEmployee = await caller('emp-none@example.test', 'employee', undefined);
      expect((await noDepartment.agent.get(PATH)).status).toBe(403);
      expect((await noEmployee.agent.get(PATH)).status).toBe(403);
    });

    it('limits the maintenance panel to the maintenance scope (DSH-S04)', async () => {
      // IT tickets: a1 (open), a4 (in progress), and a3, held by an IT employee (pending parts).
      expect((await dashboard(dm)).maintenance).toEqual({
        open: 1,
        assigned: 0,
        inProgress: 1,
        pendingParts: 1,
        assignedToMe: null,
      });
      expect((await dashboard(holder)).maintenance).toBeNull();
    });

    it('refuses anonymous, pending-password and permission-less callers (DSH-S05)', async () => {
      expect((await request(testApp.server).get(PATH)).status).toBe(401);
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['asset_manager'],
        mustChangePassword: true,
      });
      const pending = await signIn(testApp.server, 'pending@example.test');
      expect((await pending.get(PATH)).status).toBe(403);
      await createTestUser(testApp.prisma, { email: 'nobody@example.test', roleCodes: [] });
      const nobody = await signIn(testApp.server, 'nobody@example.test');
      expect((await nobody.get(PATH)).status).toBe(403);
    });

    it('ignores query parameters, so none can widen the scope (DSH-S06)', async () => {
      const plain = await dashboard(dm);
      const steered = await dm.agent.get(`${PATH}?departmentId=${hr}&scope=organization`);
      expect(steered.status).toBe(200);
      expect(steered.body).toEqual(plain);
    });

    it('returns figures only, never names or per-asset rows (DSH-S07)', async () => {
      const text = JSON.stringify(await dashboard(am));
      expect(text).not.toContain('Synthetic');
      expect(text).not.toContain('DSH-a');
      expect(text).not.toContain(ids.a1 ?? 'missing');
    });
  });
});
