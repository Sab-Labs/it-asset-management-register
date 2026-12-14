import { Logger } from '@nestjs/common';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import {
  createTestApp,
  createTestUser,
  resetDatabase,
  signIn,
  WEB_ORIGIN,
} from './support/test-app';
import type { TestApp } from './support/test-app';

const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];
const PATH = '/api/v1/assets';

interface Asset {
  id: string;
  assetTag: string;
  name: string;
  category: { id: string; code: string; name: string };
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  description: string | null;
  purchaseDate: string | null;
  purchaseCost: string | null;
  vendor: string | null;
  invoiceNumber: string | null;
  warrantyStartDate: string | null;
  warrantyEndDate: string | null;
  warrantyProvider: string | null;
  warrantyReference: string | null;
  amcDetails: string | null;
  location: { id: string; name: string } | null;
  department: { id: string; name: string } | null;
  condition: string;
  status: string;
  remarks: string | null;
  customValues: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface AssetList {
  items: Asset[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

interface HistoryEntry {
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  actorEmail: string | null;
  createdAt: string;
}

describe('asset register endpoints', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let manager: TestAgent;
  let laptops: { id: string; code: string };
  let monitors: { id: string; code: string };
  let itDepartment: { id: string };
  let hrDepartment: { id: string };
  let headOffice: { id: string };

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    await createTestUser(testApp.prisma, {
      email: 'admin@example.test',
      roleCodes: ['super_admin'],
    });
    await createTestUser(testApp.prisma, {
      email: 'am@example.test',
      roleCodes: ['asset_manager'],
    });
    admin = await signIn(testApp.server, 'admin@example.test');
    manager = await signIn(testApp.server, 'am@example.test');
    laptops = await testApp.prisma.assetCategory.update({
      where: { code: 'LAPTOP' },
      data: {
        customFieldDefinitions: [
          { key: 'ramGb', label: 'RAM (GB)', type: 'number', required: true },
          { key: 'os', label: 'Operating system', type: 'text', required: false },
        ],
      },
      select: { id: true, code: true },
    });
    monitors = await testApp.prisma.assetCategory.findUniqueOrThrow({
      where: { code: 'MONITOR' },
      select: { id: true, code: true },
    });
    itDepartment = await testApp.prisma.department.create({
      data: { code: 'IT', name: 'IT' },
      select: { id: true },
    });
    hrDepartment = await testApp.prisma.department.create({
      data: { code: 'HR', name: 'HR' },
      select: { id: true },
    });
    headOffice = await testApp.prisma.location.create({
      data: { code: 'HQ', name: 'Head office' },
      select: { id: true },
    });
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  function laptop(changes: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      name: 'Synthetic laptop',
      categoryId: laptops.id,
      condition: 'new',
      customValues: { ramGb: 16 },
      ...changes,
    };
  }

  function monitor(changes: Record<string, unknown> = {}): Record<string, unknown> {
    return { name: 'Synthetic monitor', categoryId: monitors.id, condition: 'good', ...changes };
  }

  async function create(body: Record<string, unknown>, agent: TestAgent = manager): Promise<Asset> {
    const response = await agent.post(PATH).send(body);
    expect(response.status).toBe(201);
    return response.body as Asset;
  }

  /** The editable fields of an asset, as an edit form would send them back. */
  function editBody(asset: Asset, changes: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      name: asset.name,
      manufacturer: asset.manufacturer,
      model: asset.model,
      serialNumber: asset.serialNumber,
      description: asset.description,
      purchaseDate: asset.purchaseDate,
      purchaseCost: asset.purchaseCost,
      vendor: asset.vendor,
      invoiceNumber: asset.invoiceNumber,
      warrantyStartDate: asset.warrantyStartDate,
      warrantyEndDate: asset.warrantyEndDate,
      warrantyProvider: asset.warrantyProvider,
      warrantyReference: asset.warrantyReference,
      amcDetails: asset.amcDetails,
      locationId: asset.location?.id ?? null,
      departmentId: asset.department?.id ?? null,
      condition: asset.condition,
      remarks: asset.remarks,
      customValues: asset.customValues,
      expectedUpdatedAt: asset.updatedAt,
      ...changes,
    };
  }

  async function asRole(role: string, departmentId?: string | null): Promise<TestAgent> {
    const email = `${role}@example.test`;
    const user = await createTestUser(testApp.prisma, { email, roleCodes: [role] });
    if (departmentId !== undefined) {
      await testApp.prisma.employee.create({
        data: {
          employeeCode: `E-${role}`,
          fullName: `Synthetic ${role}`,
          email,
          departmentId,
          userId: user.id,
        },
      });
    }
    return signIn(testApp.server, email);
  }

  describe('POST /assets', () => {
    it('registers an asset with every field and generates its tag', async () => {
      const asset = await create(
        laptop({
          manufacturer: 'Synthetic Corp',
          model: 'S-1',
          serialNumber: 'SN-0001',
          description: 'Developer laptop',
          purchaseDate: '2026-11-30',
          purchaseCost: '1250.50',
          vendor: 'Synthetic Supplies',
          invoiceNumber: 'INV-42',
          warrantyStartDate: '2026-11-30',
          warrantyEndDate: '2029-11-29',
          amcDetails: 'None',
          locationId: headOffice.id,
          departmentId: itDepartment.id,
          remarks: 'Spare charger included',
          customValues: { ramGb: 32, os: 'Linux' },
        }),
      );

      expect(asset).toMatchObject({
        assetTag: 'AST-LAPTOP-000001',
        name: 'Synthetic laptop',
        category: { id: laptops.id, code: 'LAPTOP', name: 'Laptop' },
        serialNumber: 'SN-0001',
        purchaseDate: '2026-11-30',
        purchaseCost: '1250.50',
        warrantyEndDate: '2029-11-29',
        location: { id: headOffice.id, name: 'Head office' },
        department: { id: itDepartment.id, name: 'IT' },
        condition: 'new',
        status: 'available',
        customValues: { ramGb: 32, os: 'Linux' },
      });
      expect(asset).not.toHaveProperty('createdById');
    });

    it('registers an asset with only the required fields', async () => {
      const asset = await create(monitor());

      expect(asset).toMatchObject({
        assetTag: 'AST-MONITOR-000001',
        manufacturer: null,
        serialNumber: null,
        purchaseCost: null,
        location: null,
        department: null,
        customValues: {},
      });
    });

    it('numbers tags per category', async () => {
      const first = await create(laptop());
      const second = await create(laptop());
      const otherCategory = await create(monitor());

      expect([first.assetTag, second.assetTag, otherCategory.assetTag]).toEqual([
        'AST-LAPTOP-000001',
        'AST-LAPTOP-000002',
        'AST-MONITOR-000001',
      ]);
    });

    it('uses the current settings prefix for new tags only', async () => {
      const before = await create(laptop());
      await testApp.prisma.organizationSettings.update({
        where: { id: 1 },
        data: { assetTagPrefix: 'IT' },
      });
      const after = await create(laptop());

      expect(before.assetTag).toBe('AST-LAPTOP-000001');
      expect(after.assetTag).toBe('IT-LAPTOP-000002');
    });

    it('gives 20 simultaneous registrations 20 different tags', async () => {
      const responses = await Promise.all(
        Array.from({ length: 20 }, () => manager.post(PATH).send(monitor())),
      );

      expect(responses.map((response) => response.status)).toEqual(Array(20).fill(201));
      const tags = responses.map((response) => (response.body as Asset).assetTag).sort();
      expect(tags).toEqual(
        Array.from(
          { length: 20 },
          (_, index) => `AST-MONITOR-${String(index + 1).padStart(6, '0')}`,
        ),
      );
    });

    it('records the registration in the lifecycle and the audit log', async () => {
      const asset = await create(laptop());

      const events = await testApp.prisma.assetLifecycleEvent.findMany({
        where: { assetId: asset.id },
      });
      const audits = await testApp.prisma.auditLog.findMany({ where: { action: 'asset.create' } });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ fromStatus: null, toStatus: 'AVAILABLE' });
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        entityType: 'asset',
        entityId: asset.id,
        outcome: 'SUCCESS',
      });
    });

    it('refuses a serial number already in use, ignoring case', async () => {
      await create(laptop({ serialNumber: 'abc-1' }));

      const response = await manager.post(PATH).send(laptop({ serialNumber: 'ABC-1' }));

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'SERIAL_TAKEN' });
    });

    it('accepts many assets without a serial number', async () => {
      await create(monitor());
      await create(monitor({ serialNumber: null }));
    });

    it.each([
      ['an inactive category', 'category', 'INVALID_CATEGORY'],
      ['an inactive location', 'location', 'INVALID_LOCATION'],
      ['an inactive department', 'department', 'INVALID_DEPARTMENT'],
    ])('refuses %s with %s', async (_label, kind, code) => {
      if (kind === 'category') {
        await testApp.prisma.assetCategory.update({
          where: { id: monitors.id },
          data: { isActive: false },
        });
      }
      if (kind === 'location') {
        await testApp.prisma.location.update({
          where: { id: headOffice.id },
          data: { isActive: false },
        });
      }
      if (kind === 'department') {
        await testApp.prisma.department.update({
          where: { id: itDepartment.id },
          data: { isActive: false },
        });
      }

      const response = await manager
        .post(PATH)
        .send(monitor({ locationId: headOffice.id, departmentId: itDepartment.id }));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code });
    });

    it.each([
      ['category', 'INVALID_CATEGORY'],
      ['locationId', 'INVALID_LOCATION'],
      ['departmentId', 'INVALID_DEPARTMENT'],
    ])('refuses an unknown %s with %s', async (field, code) => {
      const unknown = '00000000-0000-4000-8000-000000000000';
      const change = field === 'category' ? { categoryId: unknown } : { [field]: unknown };

      const response = await manager.post(PATH).send(monitor(change));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code });
    });

    it('refuses a warranty that ends before it starts', async () => {
      const response = await manager
        .post(PATH)
        .send(monitor({ warrantyStartDate: '2027-01-02', warrantyEndDate: '2027-01-01' }));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'INVALID_WARRANTY_DATES' });
    });

    it.each([
      ['a missing required value', { customValues: {} }],
      ['an unknown key', { customValues: { ramGb: 8, colour: 'red' } }],
      ['a value of the wrong type', { customValues: { ramGb: 'eight' } }],
    ])('refuses custom values with %s', async (_label, change) => {
      const response = await manager.post(PATH).send(laptop(change));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'INVALID_CUSTOM_VALUES' });
    });

    it.each([
      ['a blank name', { name: '   ' }],
      ['a 201-character name', { name: 'N'.repeat(201) }],
      ['a negative cost', { purchaseCost: '-1' }],
      ['a cost with three decimals', { purchaseCost: '1.234' }],
      ['a cost as a number', { purchaseCost: 12.5 }],
      ['an impossible date', { purchaseDate: '2026-02-30' }],
      ['a date with a time', { purchaseDate: '2026-02-01T10:00:00Z' }],
      ['an unknown condition', { condition: 'broken' }],
      ['a category id that is not a UUID', { categoryId: 'laptop' }],
      ['no condition', { condition: undefined }],
      ['custom values that are a list', { customValues: [] }],
    ])('refuses %s with VALIDATION_FAILED', async (_label, change) => {
      const response = await manager.post(PATH).send(monitor(change));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('accepts a 200-character name', async () => {
      const asset = await create(monitor({ name: 'N'.repeat(200) }));
      expect(asset.name).toHaveLength(200);
    });

    it.each([
      ['assetTag', 'AST-LAPTOP-999999'],
      ['status', 'lost'],
      ['id', '00000000-0000-4000-8000-000000000000'],
      ['createdById', '00000000-0000-4000-8000-000000000000'],
      ['createdAt', '2020-01-01T00:00:00.000Z'],
    ])('refuses a client-chosen %s', async (field, value) => {
      const response = await manager.post(PATH).send(monitor({ [field]: value }));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await testApp.prisma.asset.count()).toBe(0);
    });

    it('stores markup, SQL text and emoji literally', async () => {
      const text = `<script>alert(1)</script> '; DROP TABLE assets; -- 💻`;

      const asset = await create(monitor({ name: text, remarks: text }));
      const read = (await manager.get(`${PATH}/${asset.id}`)).body as Asset;

      expect(read.name).toBe(text);
      expect(read.remarks).toBe(text);
    });
  });

  describe('GET /assets', () => {
    beforeEach(async () => {
      await create(
        laptop({
          name: 'Alpha laptop',
          serialNumber: 'SER-A',
          manufacturer: 'Contoso',
          departmentId: itDepartment.id,
          locationId: headOffice.id,
          purchaseDate: '2026-01-10',
        }),
      );
      await create(
        laptop({
          name: 'Beta laptop',
          model: 'BX-9',
          condition: 'fair',
          purchaseDate: '2026-03-01',
        }),
      );
      await create(monitor({ name: 'Gamma monitor', departmentId: hrDepartment.id }));
    });

    async function list(query: string): Promise<AssetList> {
      const response = await manager.get(`${PATH}${query}`);
      expect(response.status).toBe(200);
      return response.body as AssetList;
    }

    it('pages the register', async () => {
      const first = await list('?page=1&pageSize=2&sortBy=assetTag');
      const second = await list('?page=2&pageSize=2&sortBy=assetTag');

      expect(first).toMatchObject({ page: 1, pageSize: 2, totalItems: 3, totalPages: 2 });
      expect(first.items.map((item) => item.assetTag)).toEqual([
        'AST-LAPTOP-000001',
        'AST-LAPTOP-000002',
      ]);
      expect(second.items.map((item) => item.assetTag)).toEqual(['AST-MONITOR-000001']);
    });

    it.each([
      ['a tag', 'monitor-000001', ['Gamma monitor']],
      ['a name', 'beta', ['Beta laptop']],
      ['a serial number', 'ser-a', ['Alpha laptop']],
      ['a manufacturer', 'contoso', ['Alpha laptop']],
      ['a model', 'bx-9', ['Beta laptop']],
    ])('searches by %s', async (_label, search, names) => {
      const result = await list(`?search=${encodeURIComponent(search)}`);
      expect(result.items.map((item) => item.name)).toEqual(names);
    });

    it('filters by category, department, location, condition and status', async () => {
      expect((await list(`?categoryId=${monitors.id}`)).totalItems).toBe(1);
      expect((await list(`?departmentId=${itDepartment.id}`)).items[0]?.name).toBe('Alpha laptop');
      expect((await list(`?locationId=${headOffice.id}`)).totalItems).toBe(1);
      expect((await list('?condition=fair')).items[0]?.name).toBe('Beta laptop');
      expect((await list('?status=available')).totalItems).toBe(3);
      expect((await list('?status=lost')).totalItems).toBe(0);
    });

    it('sorts by name, purchase date and creation time in either direction', async () => {
      expect(
        (await list('?sortBy=name&sortDirection=desc')).items.map((item) => item.name),
      ).toEqual(['Gamma monitor', 'Beta laptop', 'Alpha laptop']);
      expect(
        (await list('?sortBy=purchaseDate&sortDirection=asc&categoryId=' + laptops.id)).items.map(
          (item) => item.name,
        ),
      ).toEqual(['Alpha laptop', 'Beta laptop']);
      expect((await list('?sortBy=createdAt')).items[0]?.name).toBe('Alpha laptop');
    });

    it.each(['?sortBy=serialNumber', '?status=broken', '?pageSize=101', '?categoryId=abc'])(
      'refuses the query %s',
      async (query) => {
        const response = await manager.get(`${PATH}${query}`);
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      },
    );
  });

  describe('GET /assets/:id', () => {
    it('returns one asset, 404 for an unknown id and 400 for a malformed one', async () => {
      const asset = await create(laptop());

      expect((await manager.get(`${PATH}/${asset.id}`)).body).toMatchObject({ id: asset.id });
      const missing = await manager.get(`${PATH}/00000000-0000-4000-8000-000000000000`);
      expect(missing.status).toBe(404);
      expect(missing.body).toMatchObject({ code: 'NOT_FOUND' });
      expect((await manager.get(`${PATH}/not-a-uuid`)).status).toBe(400);
    });
  });

  describe('PATCH /assets/:id', () => {
    it('updates every editable field and audits the changed field names only', async () => {
      const asset = await create(laptop({ serialNumber: 'SN-1', purchaseCost: '10.00' }));

      const response = await manager.patch(`${PATH}/${asset.id}`).send(
        editBody(asset, {
          name: 'Renamed laptop',
          serialNumber: 'SN-2',
          purchaseCost: '20.00',
          invoiceNumber: 'INV-9',
          departmentId: hrDepartment.id,
          locationId: headOffice.id,
          condition: 'damaged',
          customValues: { ramGb: 64 },
        }),
      );

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        assetTag: asset.assetTag,
        category: { id: laptops.id },
        status: 'available',
        name: 'Renamed laptop',
        serialNumber: 'SN-2',
        purchaseCost: '20.00',
        department: { id: hrDepartment.id },
        condition: 'damaged',
        customValues: { ramGb: 64 },
      });
      const audits = await testApp.prisma.auditLog.findMany({ where: { action: 'asset.update' } });
      expect(audits).toHaveLength(1);
      const metadata = JSON.stringify(audits[0]?.metadata);
      expect(metadata).toContain('purchaseCost');
      expect(metadata).toContain('serialNumber');
      for (const value of ['20.00', 'SN-2', 'INV-9']) {
        expect(metadata).not.toContain(value);
      }
    });

    it('refuses a stale copy, and lets only one of two simultaneous edits win', async () => {
      const asset = await create(laptop());
      await manager.patch(`${PATH}/${asset.id}`).send(editBody(asset, { name: 'First' }));

      const stale = await manager
        .patch(`${PATH}/${asset.id}`)
        .send(editBody(asset, { name: 'Late' }));
      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });

      const fresh = (await manager.get(`${PATH}/${asset.id}`)).body as Asset;
      const both = await Promise.all([
        manager.patch(`${PATH}/${asset.id}`).send(editBody(fresh, { name: 'One' })),
        manager.patch(`${PATH}/${asset.id}`).send(editBody(fresh, { name: 'Two' })),
      ]);
      expect(both.map((response) => response.status).sort()).toEqual([200, 409]);
    });

    it.each([
      ['categoryId', 'the monitor category'],
      ['assetTag', 'AST-X-1'],
      ['status', 'lost'],
    ])('refuses a change of %s', async (field, value) => {
      const asset = await create(laptop());
      const response = await manager
        .patch(`${PATH}/${asset.id}`)
        .send(editBody(asset, { [field]: value === 'the monitor category' ? monitors.id : value }));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('refuses a serial number another asset uses', async () => {
      await create(laptop({ serialNumber: 'TAKEN' }));
      const asset = await create(laptop());

      const response = await manager
        .patch(`${PATH}/${asset.id}`)
        .send(editBody(asset, { serialNumber: 'taken' }));

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'SERIAL_TAKEN' });
    });

    it('answers 404 for an unknown asset', async () => {
      const asset = await create(laptop());
      const response = await manager
        .patch(`${PATH}/00000000-0000-4000-8000-000000000000`)
        .send(editBody(asset));
      expect(response.status).toBe(404);
    });
  });

  describe('PATCH /assets/:id/status and GET /assets/:id/history', () => {
    it('marks an asset lost and found, with reasons in the history and the audit log', async () => {
      const asset = await create(laptop());

      const lost = await manager
        .patch(`${PATH}/${asset.id}/status`)
        .send({ status: 'lost', reason: 'Left on a train', expectedUpdatedAt: asset.updatedAt });
      expect(lost.status).toBe(200);
      expect(lost.body).toMatchObject({ status: 'lost' });

      const found = await manager.patch(`${PATH}/${asset.id}/status`).send({
        status: 'available',
        reason: 'Returned by the rail company',
        expectedUpdatedAt: (lost.body as Asset).updatedAt,
      });
      expect(found.status).toBe(200);

      const history = (await manager.get(`${PATH}/${asset.id}/history`)).body as HistoryEntry[];
      expect(history.map((entry) => [entry.fromStatus, entry.toStatus, entry.reason])).toEqual([
        ['lost', 'available', 'Returned by the rail company'],
        ['available', 'lost', 'Left on a train'],
        [null, 'available', null],
      ]);
      expect(history[0]?.actorEmail).toBe('am@example.test');
      expect(
        await testApp.prisma.auditLog.count({
          where: { action: 'asset.status', entityId: asset.id },
        }),
      ).toBe(2);
    });

    it.each(['available', 'assigned', 'retired', 'maintenance'])(
      'refuses a change from available to %s',
      async (status) => {
        const asset = await create(laptop());

        const response = await manager
          .patch(`${PATH}/${asset.id}/status`)
          .send({ status, reason: 'Synthetic', expectedUpdatedAt: asset.updatedAt });

        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
      },
    );

    it.each([
      ['no reason', { reason: undefined }],
      ['a blank reason', { reason: '   ' }],
      ['a reason over 500 characters', { reason: 'r'.repeat(501) }],
      ['an unknown status', { status: 'gone' }],
    ])('refuses %s', async (_label, change) => {
      const asset = await create(laptop());

      const response = await manager.patch(`${PATH}/${asset.id}/status`).send({
        status: 'lost',
        reason: 'Synthetic',
        expectedUpdatedAt: asset.updatedAt,
        ...change,
      });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('refuses a stale status change', async () => {
      const asset = await create(laptop());
      await manager.patch(`${PATH}/${asset.id}`).send(editBody(asset, { name: 'Edited' }));

      const response = await manager
        .patch(`${PATH}/${asset.id}/status`)
        .send({ status: 'lost', reason: 'Synthetic', expectedUpdatedAt: asset.updatedAt });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'STALE_UPDATE' });
    });
  });

  describe('organization currency once costs exist (T64)', () => {
    async function settings(): Promise<Record<string, unknown>> {
      return (await admin.get('/api/v1/settings')).body as Record<string, unknown>;
    }

    function withCurrency(
      current: Record<string, unknown>,
      currency: string,
    ): Record<string, unknown> {
      const { updatedAt, ...values } = current;
      return { ...values, currency, expectedUpdatedAt: updatedAt };
    }

    it('allows a currency change while no asset has a cost', async () => {
      await create(monitor());

      const response = await admin
        .patch('/api/v1/settings')
        .send(withCurrency(await settings(), 'EUR'));

      expect(response.status).toBe(200);
    });

    it('refuses a currency change once an asset has a cost, but saves other settings', async () => {
      await create(monitor({ purchaseCost: '99.99' }));

      const refused = await admin
        .patch('/api/v1/settings')
        .send(withCurrency(await settings(), 'EUR'));
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'CURRENCY_IN_USE' });

      const current = await settings();
      const other = await admin
        .patch('/api/v1/settings')
        .send({ ...withCurrency(current, 'USD'), name: 'Renamed Co' });
      expect(other.status).toBe(200);
    });
  });

  describe('security', () => {
    const reads: [string, (id: string) => string][] = [
      ['list', () => PATH],
      ['read', (id) => `${PATH}/${id}`],
      ['history', (id) => `${PATH}/${id}/history`],
    ];

    it.each(
      ROLE_CODES.flatMap((role) => reads.map(([label, path]) => [role, label, path] as const)),
    )('%s trying to %s', async (role, _label, path) => {
      const asset = await create(laptop({ departmentId: itDepartment.id }));
      const caller = await asRole(
        role,
        role === 'department_manager' ? itDepartment.id : undefined,
      );

      const response = await caller.get(path(asset.id));

      expect(response.status).toBe(role === 'employee' ? 403 : 200);
    });

    it.each(ROLE_CODES)('%s trying to register, edit and change status', async (role) => {
      const asset = await create(laptop());
      const caller = await asRole(role);
      const allowed = role === 'super_admin' || role === 'asset_manager';

      const created = await caller.post(PATH).send(monitor());
      const edited = await caller.patch(`${PATH}/${asset.id}`).send(editBody(asset, { name: 'X' }));
      const status = await caller
        .patch(`${PATH}/${asset.id}/status`)
        .send({ status: 'lost', reason: 'Synthetic', expectedUpdatedAt: asset.updatedAt });

      if (allowed) {
        expect([created.status, edited.status]).toEqual([201, 200]);
        expect(status.status).toBe(409);
      } else {
        expect([created.status, edited.status, status.status]).toEqual([403, 403, 403]);
        expect(created.body).toMatchObject({ code: 'FORBIDDEN' });
      }
    });

    it('refuses anonymous, pending-password and deactivated callers', async () => {
      const asset = await create(laptop());
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['asset_manager'],
        mustChangePassword: true,
      });
      await createTestUser(testApp.prisma, {
        email: 'gone@example.test',
        roleCodes: ['asset_manager'],
      });
      const pending = await signIn(testApp.server, 'pending@example.test');
      const gone = await signIn(testApp.server, 'gone@example.test');
      await testApp.prisma.user.update({
        where: { email: 'gone@example.test' },
        data: { isActive: false },
      });

      expect((await request(testApp.server).get(PATH)).status).toBe(401);
      expect((await pending.get(`${PATH}/${asset.id}`)).status).toBe(403);
      expect((await gone.get(PATH)).status).toBe(401);
    });

    it('refuses a write from a foreign origin', async () => {
      const response = await manager
        .post(PATH)
        .set('Origin', 'https://evil.example')
        .send(monitor());

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'ORIGIN_NOT_ALLOWED' });
      expect(WEB_ORIGIN).not.toBe('https://evil.example');
    });

    describe('a department manager', () => {
      it('sees only their own department, whatever the filter, and 404 elsewhere with a log', async () => {
        const own = await create(laptop({ departmentId: itDepartment.id }));
        const other = await create(laptop({ departmentId: hrDepartment.id }));
        const unplaced = await create(monitor());
        const caller = await asRole('department_manager', itDepartment.id);
        const warn = jest.spyOn(Logger.prototype, 'warn');

        const list = (await caller.get(PATH)).body as AssetList;
        const forced = (await caller.get(`${PATH}?departmentId=${hrDepartment.id}`))
          .body as AssetList;
        const hidden = await caller.get(`${PATH}/${other.id}`);
        const hiddenUnplaced = await caller.get(`${PATH}/${unplaced.id}/history`);

        expect(list.items.map((item) => item.id)).toEqual([own.id]);
        expect(forced).toMatchObject({ items: [], totalItems: 0 });
        expect(hidden.status).toBe(404);
        expect(hidden.body).toMatchObject({ code: 'NOT_FOUND' });
        expect(hiddenUnplaced.status).toBe(404);
        const logged = warn.mock.calls.map((call) => JSON.stringify(call));
        expect(
          logged.some((line) => line.includes('authz.denied') && line.includes(other.id)),
        ).toBe(true);
        warn.mockRestore();
      });

      it('is refused when they belong to no department', async () => {
        const asset = await create(laptop());
        const caller = await asRole('department_manager', null);

        expect((await caller.get(PATH)).status).toBe(403);
        expect((await caller.get(`${PATH}/${asset.id}`)).status).toBe(403);
      });
    });

    it('answers errors with a stable code and trace id and no internals', async () => {
      await create(laptop({ serialNumber: 'DUP' }));

      const response = await manager.post(PATH).send(laptop({ serialNumber: 'dup' }));
      const text = JSON.stringify(response.body);

      expect(response.body).toMatchObject({ code: 'SERIAL_TAKEN' });
      expect(typeof (response.body as { traceId: unknown }).traceId).toBe('string');
      expect(text).not.toMatch(/uq_assets|SELECT|\.ts:|Prisma/);
    });

    it('refuses a body over the size limit', async () => {
      const response = await manager.post(PATH).send(monitor({ remarks: 'x'.repeat(200_000) }));

      expect(response.status).toBe(413);
    });
  });
});
