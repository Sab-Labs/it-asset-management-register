import { Logger } from '@nestjs/common';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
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

const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];
const ASSETS = '/api/v1/assets';
const WARRANTY_VIEW = '/api/v1/warranties/expiring';
const AMC_VIEW = '/api/v1/amc/expiring';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

interface Expiry {
  state: 'active' | 'expiring' | 'expired';
  daysLeft: number;
  reminderDay: number | null;
}

interface Contract {
  id: string;
  assetId: string;
  vendor: string;
  contractReference: string;
  startDate: string;
  endDate: string;
  cost: string | null;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  expiry: Expiry;
}

interface WarrantyRead {
  warranty: {
    provider: string | null;
    reference: string | null;
    startDate: string | null;
    endDate: string | null;
    expiry: Expiry | null;
  };
  contracts: Contract[];
}

interface WarrantyItem {
  asset: { id: string; assetTag: string; name: string };
  warrantyProvider: string | null;
  warrantyReference: string | null;
  warrantyEndDate: string;
  expiry: Expiry;
}

interface AmcItem {
  id: string;
  asset: { id: string; assetTag: string; name: string };
  vendor: string;
  contractReference: string;
  startDate: string;
  endDate: string;
  expiry: Expiry;
}

interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

describe('warranty and AMC endpoints', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let manager: TestAgent;
  let support: TestAgent;
  let monitorCategory: string;
  const today = (timeZone = 'UTC'): string => todayInTimeZone(timeZone, new Date());

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    monitorCategory = (
      await testApp.prisma.assetCategory.findUniqueOrThrow({ where: { code: 'MONITOR' } })
    ).id;
    admin = await as('admin@example.test', 'super_admin');
    manager = await as('am@example.test', 'asset_manager');
    support = await as('it@example.test', 'it_support');
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  async function as(email: string, role: string): Promise<TestAgent> {
    await createTestUser(testApp.prisma, { email, roleCodes: [role] });
    return signIn(testApp.server, email);
  }

  async function asset(changes: Record<string, unknown> = {}): Promise<string> {
    const response = await manager.post(ASSETS).send({
      name: 'Synthetic monitor',
      categoryId: monitorCategory,
      condition: 'good',
      ...changes,
    });
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  const contractsPath = (assetId: string): string => `${ASSETS}/${assetId}/amc-contracts`;

  async function contract(
    assetId: string,
    changes: Record<string, unknown> = {},
    agent: TestAgent = manager,
  ) {
    return agent.post(contractsPath(assetId)).send({
      vendor: 'Synthetic Service Co',
      contractReference: 'AMC-0001',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      cost: '1200.50',
      notes: 'Synthetic note',
      ...changes,
    });
  }

  async function auditRows(action: string) {
    return testApp.prisma.auditLog.findMany({
      where: { action },
      orderBy: { createdAt: 'asc' },
      select: { outcome: true, entityId: true, metadata: true },
    });
  }

  describe('warranty fields on the asset (WAR-A08)', () => {
    it('saves the provider and reference on create, requires them on edit, and clears them with null', async () => {
      const assetId = await asset({
        warrantyProvider: 'Synthetic Warranty Ltd',
        warrantyReference: 'W-123',
        warrantyStartDate: '2026-01-01',
        warrantyEndDate: '2027-01-01',
      });
      const created = await manager.get(`${ASSETS}/${assetId}`);
      expect(created.body).toMatchObject({
        warrantyProvider: 'Synthetic Warranty Ltd',
        warrantyReference: 'W-123',
      });

      const record = created.body as Record<string, unknown> & {
        location: { id: string } | null;
        department: { id: string } | null;
      };
      const base = {
        ...Object.fromEntries(
          [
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
            'amcDetails',
            'condition',
            'remarks',
            'customValues',
          ].map((key) => [key, record[key]]),
        ),
        locationId: record.location?.id ?? null,
        departmentId: record.department?.id ?? null,
        expectedUpdatedAt: record.updatedAt,
      };
      const missing = await manager.patch(`${ASSETS}/${assetId}`).send(base);
      expect(missing.status).toBe(400);

      const edited = await manager
        .patch(`${ASSETS}/${assetId}`)
        .send({ ...base, warrantyProvider: null, warrantyReference: null });

      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({ warrantyProvider: null, warrantyReference: null });
    });

    it('refuses an over-long provider or reference', async () => {
      const base = { name: 'X', categoryId: monitorCategory, condition: 'good' };
      expect(
        (await manager.post(ASSETS).send({ ...base, warrantyProvider: 'p'.repeat(201) })).status,
      ).toBe(400);
      expect(
        (await manager.post(ASSETS).send({ ...base, warrantyReference: 'r'.repeat(101) })).status,
      ).toBe(400);
    });
  });

  describe('AMC contracts', () => {
    it('creates a contract and audits it with ids and dates only (WAR-A01, WAR-S05)', async () => {
      const assetId = await asset();

      const response = await contract(assetId);

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        assetId,
        vendor: 'Synthetic Service Co',
        contractReference: 'AMC-0001',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        cost: '1200.50',
        notes: 'Synthetic note',
        createdBy: 'am@example.test',
      });
      const id = (response.body as Contract).id;
      expect(await auditRows('amc.create')).toEqual([
        {
          outcome: 'SUCCESS',
          entityId: assetId,
          metadata: { contractId: id, startDate: '2026-01-01', endDate: '2026-12-31' },
        },
      ]);
    });

    it('reads the warranty and contracts, latest end first, with expiry states (WAR-A02)', async () => {
      const day = today();
      const assetId = await asset({
        warrantyProvider: 'Synthetic Warranty Ltd',
        warrantyStartDate: addDays(day, -300),
        warrantyEndDate: addDays(day, 20),
      });
      await contract(assetId, { startDate: addDays(day, -400), endDate: addDays(day, -40) });
      await contract(assetId, {
        contractReference: 'AMC-0002',
        startDate: addDays(day, -39),
        endDate: addDays(day, 45),
        cost: null,
        notes: null,
      });

      const response = await support.get(`${ASSETS}/${assetId}/warranty`);

      expect(response.status).toBe(200);
      const body = response.body as WarrantyRead;
      expect(body.warranty).toEqual({
        provider: 'Synthetic Warranty Ltd',
        reference: null,
        startDate: addDays(day, -300),
        endDate: addDays(day, 20),
        expiry: { state: 'expiring', daysLeft: 20, reminderDay: 30 },
      });
      expect(body.contracts.map((item) => [item.contractReference, item.expiry])).toEqual([
        ['AMC-0002', { state: 'expiring', daysLeft: 45, reminderDay: 60 }],
        ['AMC-0001', { state: 'expired', daysLeft: -40, reminderDay: null }],
      ]);
      expect(body.contracts[0]?.cost).toBeNull();
    });

    it('reads an asset with no warranty end and no contracts', async () => {
      const assetId = await asset();

      const response = await manager.get(`${ASSETS}/${assetId}/warranty`);

      expect(response.body).toEqual({
        warranty: { provider: null, reference: null, startDate: null, endDate: null, expiry: null },
        contracts: [],
      });
    });

    it('edits with the version read, and refuses a stale edit (WAR-A03)', async () => {
      const assetId = await asset();
      const created = (await contract(assetId)).body as Contract;
      const body = {
        vendor: 'Renamed Service Co',
        contractReference: 'AMC-0001-R',
        startDate: '2026-01-01',
        endDate: '2026-11-30',
        cost: null,
        notes: null,
        expectedUpdatedAt: created.updatedAt,
      };

      const first = await manager.patch(`${contractsPath(assetId)}/${created.id}`).send(body);
      const stale = await manager.patch(`${contractsPath(assetId)}/${created.id}`).send(body);

      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ vendor: 'Renamed Service Co', cost: null, notes: null });
      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect(await auditRows('amc.update')).toEqual([
        {
          outcome: 'SUCCESS',
          entityId: assetId,
          metadata: { contractId: created.id, startDate: '2026-01-01', endDate: '2026-11-30' },
        },
      ]);
    });

    it('refuses an overlapping contract and accepts an adjacent one (WAR-A04)', async () => {
      const assetId = await asset();
      await contract(assetId);

      const overlapping = await contract(assetId, {
        startDate: '2026-12-31',
        endDate: '2027-06-30',
      });
      const adjacent = await contract(assetId, { startDate: '2027-01-01', endDate: '2027-12-31' });

      expect(overlapping.status).toBe(409);
      expect(overlapping.body).toMatchObject({ code: 'AMC_OVERLAP' });
      expect(adjacent.status).toBe(201);
    });

    it('refuses an edit that would overlap another contract, but not itself', async () => {
      const assetId = await asset();
      const first = (await contract(assetId)).body as Contract;
      await contract(assetId, { startDate: '2027-01-01', endDate: '2027-12-31' });
      const edit = (endDate: string, expectedUpdatedAt: string) =>
        manager.patch(`${contractsPath(assetId)}/${first.id}`).send({
          vendor: first.vendor,
          contractReference: first.contractReference,
          startDate: first.startDate,
          endDate,
          cost: first.cost,
          notes: first.notes,
          expectedUpdatedAt,
        });

      const overlapping = await edit('2027-01-15', first.updatedAt);
      const shrinking = await edit('2026-06-30', first.updatedAt);

      expect(overlapping.status).toBe(409);
      expect(overlapping.body).toMatchObject({ code: 'AMC_OVERLAP' });
      expect(shrinking.status).toBe(200);
    });

    it('lets exactly one of two simultaneous overlapping contracts in (WAR-A05)', async () => {
      const assetId = await asset();
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const results = await Promise.all([
        contract(assetId, { contractReference: 'A' }),
        contract(assetId, { contractReference: 'B' }),
      ]);

      expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
      expect(await testApp.prisma.assetAmcContract.count({ where: { assetId } })).toBe(1);
    });

    it.each([
      ['end before start', { startDate: '2026-02-01', endDate: '2026-01-31' }],
      ['bad date', { startDate: '2026-02-30' }],
      ['negative cost', { cost: '-1.00' }],
      ['numeric cost', { cost: 1200 }],
      ['three decimals', { cost: '1.005' }],
      ['blank vendor', { vendor: '   ' }],
      ['over-long vendor', { vendor: 'v'.repeat(201) }],
      ['over-long reference', { contractReference: 'r'.repeat(101) }],
      ['over-long notes', { notes: 'n'.repeat(1001) }],
      ['missing reference', { contractReference: undefined }],
    ])('refuses %s with 400 (WAR-A06)', async (_label, changes) => {
      const assetId = await asset();

      const response = await contract(assetId, changes);

      expect(response.status).toBe(400);
      expect(await testApp.prisma.assetAmcContract.count()).toBe(0);
    });

    it('accepts a same-day contract (WAR-D05)', async () => {
      const assetId = await asset();

      expect(
        (await contract(assetId, { startDate: '2026-05-05', endDate: '2026-05-05' })).status,
      ).toBe(201);
    });

    it('answers 404 for an unknown asset or contract, or a contract of another asset (WAR-A07)', async () => {
      const assetId = await asset();
      const other = await asset();
      const created = (await contract(assetId)).body as Contract;
      const edit = {
        vendor: 'X',
        contractReference: 'Y',
        startDate: '2026-01-01',
        endDate: '2026-01-02',
        cost: null,
        notes: null,
        expectedUpdatedAt: created.updatedAt,
      };

      expect((await contract(UNKNOWN)).status).toBe(404);
      expect((await manager.get(`${ASSETS}/${UNKNOWN}/warranty`)).status).toBe(404);
      expect((await manager.patch(`${contractsPath(assetId)}/${UNKNOWN}`).send(edit)).status).toBe(
        404,
      );
      expect((await manager.patch(`${contractsPath(other)}/${created.id}`).send(edit)).status).toBe(
        404,
      );
      expect((await manager.get(`${ASSETS}/not-a-uuid/warranty`)).status).toBe(400);
    });

    it.each([['id'], ['assetId'], ['createdById']])(
      'refuses the client-set field %s (WAR-S04)',
      async (field) => {
        const assetId = await asset();

        expect((await contract(assetId, { [field]: UNKNOWN })).status).toBe(400);
      },
    );

    it('refuses a write from another origin (WAR-S07)', async () => {
      const assetId = await asset();

      const response = await manager
        .post(contractsPath(assetId))
        .set('Origin', 'https://evil.example')
        .send({
          vendor: 'X',
          contractReference: 'Y',
          startDate: '2026-01-01',
          endDate: '2026-01-02',
        });

      expect(response.status).toBe(403);
      expect(WEB_ORIGIN).not.toBe('https://evil.example');
    });
  });

  describe('expiry views', () => {
    it('lists expiring and expired warranties with days left and interval (WAR-A09)', async () => {
      const day = today();
      const ends = { soon: 20, edge: 90, beyond: 91, onDay: 0, gone: -1, older: -30 };
      const ids: Record<string, string> = {};
      for (const [name, offset] of Object.entries(ends)) {
        ids[name] = await asset({
          name: `Asset ${name}`,
          warrantyProvider: `Provider ${name}`,
          warrantyEndDate: addDays(day, offset),
        });
      }
      await asset({ name: 'No warranty' });

      const expiring = (await support.get(WARRANTY_VIEW)).body as Page<WarrantyItem>;
      const expired = (await support.get(`${WARRANTY_VIEW}?state=expired`))
        .body as Page<WarrantyItem>;

      expect(expiring.items.map((item) => [item.asset.name, item.expiry])).toEqual([
        ['Asset onDay', { state: 'expiring', daysLeft: 0, reminderDay: 0 }],
        ['Asset soon', { state: 'expiring', daysLeft: 20, reminderDay: 30 }],
        ['Asset edge', { state: 'expiring', daysLeft: 90, reminderDay: 90 }],
      ]);
      expect(expiring.items[0]?.warrantyProvider).toBe('Provider onDay');
      expect(expired.items.map((item) => [item.asset.name, item.expiry.daysLeft])).toEqual([
        ['Asset gone', -1],
        ['Asset older', -30],
      ]);
    });

    it('follows the reminder days in settings (SET-1)', async () => {
      const day = today();
      await asset({ name: 'At 40', warrantyEndDate: addDays(day, 40) });
      const settings = await admin.get('/api/v1/settings');
      const current = settings.body as Record<string, unknown>;
      const changed = await admin.patch('/api/v1/settings').send({
        name: current['name'],
        currency: current['currency'],
        timeZone: current['timeZone'],
        assetTagPrefix: current['assetTagPrefix'],
        allocationApprovalEnabled: current['allocationApprovalEnabled'],
        warrantyReminderDays: [14, 7],
        expectedUpdatedAt: current['updatedAt'],
      });
      expect(changed.status).toBe(200);

      const response = (await manager.get(WARRANTY_VIEW)).body as Page<WarrantyItem>;

      expect(response.items).toEqual([]);
    });

    it("counts days from today in the organization's time zone (WAR-A11)", async () => {
      const zone = 'Pacific/Kiritimati';
      const localToday = today(zone);
      await asset({ name: 'Ends local today', warrantyEndDate: localToday });
      await testApp.prisma.organizationSettings.updateMany({ data: { timeZone: zone } });

      const response = (await manager.get(WARRANTY_VIEW)).body as Page<WarrantyItem>;

      expect(response.items.map((item) => item.expiry.daysLeft)).toEqual([0]);
    });

    it("lists each asset's latest contract when due or expired (WAR-A10)", async () => {
      const day = today();
      const due = await asset({ name: 'Due' });
      await contract(due, { startDate: addDays(day, -300), endDate: addDays(day, 10) });
      const renewed = await asset({ name: 'Renewed' });
      await contract(renewed, { startDate: addDays(day, -300), endDate: addDays(day, 5) });
      await contract(renewed, { startDate: addDays(day, 6), endDate: addDays(day, 371) });
      const lapsed = await asset({ name: 'Lapsed' });
      await contract(lapsed, { startDate: addDays(day, -300), endDate: addDays(day, -3) });

      const dueList = (await support.get(AMC_VIEW)).body as Page<AmcItem>;
      const expiredList = (await support.get(`${AMC_VIEW}?state=expired`)).body as Page<AmcItem>;

      expect(dueList.items.map((item) => [item.asset.name, item.expiry])).toEqual([
        ['Due', { state: 'expiring', daysLeft: 10, reminderDay: 30 }],
      ]);
      expect(expiredList.items.map((item) => [item.asset.name, item.expiry.daysLeft])).toEqual([
        ['Lapsed', -3],
      ]);
    });

    it('pages both views (WAR-A12)', async () => {
      const day = today();
      for (const offset of [1, 2, 3]) {
        await asset({ name: `Paged ${String(offset)}`, warrantyEndDate: addDays(day, offset) });
      }

      const second = (await manager.get(`${WARRANTY_VIEW}?page=2&pageSize=2`))
        .body as Page<WarrantyItem>;
      const amc = (await manager.get(`${AMC_VIEW}?pageSize=2`)).body as Page<AmcItem>;

      expect(second).toMatchObject({ page: 2, pageSize: 2, totalItems: 3, totalPages: 2 });
      expect(second.items.map((item) => item.asset.name)).toEqual(['Paged 3']);
      expect(amc).toMatchObject({ items: [], totalItems: 0 });
    });

    it('refuses an unknown state or a page size over the cap', async () => {
      expect((await manager.get(`${WARRANTY_VIEW}?state=soon`)).status).toBe(400);
      expect((await manager.get(`${AMC_VIEW}?state=expiring`)).status).toBe(400);
      expect((await manager.get(`${WARRANTY_VIEW}?pageSize=1000`)).status).toBe(400);
    });
  });

  describe('who may do what (WAR-S01 to WAR-S03)', () => {
    it.each(ROLE_CODES)('%s', async (role) => {
      const assetId = await asset();
      const existing = (await contract(assetId)).body as Contract;
      const caller = await as(`${role}-matrix@example.test`, role);
      const canManage = role === 'super_admin' || role === 'asset_manager';
      const canRead = canManage || role === 'it_support';

      const created = await contract(
        assetId,
        { startDate: '2028-01-01', endDate: '2028-12-31' },
        caller,
      );
      const edited = await caller.patch(`${contractsPath(assetId)}/${existing.id}`).send({
        vendor: 'Matrix',
        contractReference: 'M',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        cost: null,
        notes: null,
        expectedUpdatedAt: existing.updatedAt,
      });

      expect(created.status).toBe(canManage ? 201 : 403);
      expect(edited.status).toBe(canManage ? 200 : 403);
      for (const path of [`${ASSETS}/${assetId}/warranty`, WARRANTY_VIEW, AMC_VIEW]) {
        expect([path, (await caller.get(path)).status]).toEqual([path, canRead ? 200 : 403]);
      }
    });

    it('answers 401 to an anonymous caller everywhere', async () => {
      const assetId = await asset();
      for (const path of [`${ASSETS}/${assetId}/warranty`, WARRANTY_VIEW, AMC_VIEW]) {
        expect((await request(testApp.server).get(path)).status).toBe(401);
      }
      expect(
        (await request(testApp.server).post(contractsPath(assetId)).set('Origin', WEB_ORIGIN))
          .status,
      ).toBe(401);
    });

    it('answers 403 to a user who must change their password first', async () => {
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['asset_manager'],
        mustChangePassword: true,
      });
      const pending = await signIn(testApp.server, 'pending@example.test');

      expect((await pending.get(WARRANTY_VIEW)).status).toBe(403);
    });
  });
});
