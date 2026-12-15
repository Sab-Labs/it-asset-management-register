import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { todayInTimeZone } from '../src/assignments/assignment-rules';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const ASSETS = '/api/v1/assets';
const CATEGORIES = '/api/v1/asset-categories';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

interface Asset {
  id: string;
  name: string;
  purchaseCost: string | null;
  purchaseDate: string | null;
  updatedAt: string;
  [field: string]: unknown;
}

interface Category {
  id: string;
  name: string;
  description: string | null;
  customFieldDefinitions: unknown[];
  defaultUsefulLifeYears: number | null;
  defaultResidualPercent: string | null;
  updatedAt: string;
}

interface Depreciation {
  configured: boolean;
  missing: string[];
  purchaseCost?: string;
  residualValue?: string | null;
  usefulLifeYears?: number;
  startDate?: string;
  endDate?: string;
  asOf?: string;
  monthsElapsed?: number;
  annualDepreciation?: string;
  accumulatedDepreciation?: string;
  bookValue?: string;
  fullyDepreciated?: boolean;
  schedule?: { year: number; depreciation: string; closingBookValue: string }[];
  updatedAt: string;
}

describe('asset depreciation endpoints (M11)', () => {
  let testApp: TestApp;
  let admin: TestAgent;
  let manager: TestAgent;
  let monitorCategory: string;
  const today = (): string => todayInTimeZone('UTC', new Date());

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    monitorCategory = (
      await testApp.prisma.assetCategory.findUniqueOrThrow({ where: { code: 'MONITOR' } })
    ).id;
    await createTestUser(testApp.prisma, {
      email: 'admin@example.test',
      roleCodes: ['super_admin'],
    });
    admin = await signIn(testApp.server, 'admin@example.test');
    await createTestUser(testApp.prisma, {
      email: 'am@example.test',
      roleCodes: ['asset_manager'],
    });
    manager = await signIn(testApp.server, 'am@example.test');
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  async function as(role: string): Promise<TestAgent> {
    const email = `${role}@example.test`;
    await createTestUser(testApp.prisma, { email, roleCodes: [role] });
    return signIn(testApp.server, email);
  }

  async function asset(changes: Record<string, unknown> = {}): Promise<Asset> {
    const response = await manager.post(ASSETS).send({
      name: 'Synthetic monitor',
      categoryId: monitorCategory,
      condition: 'good',
      purchaseDate: '2026-01-15',
      purchaseCost: '1200.00',
      ...changes,
    });
    expect(response.status).toBe(201);
    return response.body as Asset;
  }

  async function category(): Promise<Category> {
    return (await admin.get(`${CATEGORIES}/${monitorCategory}`)).body as Category;
  }

  function editCategory(current: Category, changes: Record<string, unknown>) {
    return admin.patch(`${CATEGORIES}/${current.id}`).send({
      name: current.name,
      description: current.description,
      customFieldDefinitions: current.customFieldDefinitions,
      expectedUpdatedAt: current.updatedAt,
      ...changes,
    });
  }

  function settings(by: TestAgent, current: Asset, changes: Record<string, unknown> = {}) {
    return by.patch(`${ASSETS}/${current.id}/depreciation`).send({
      usefulLifeYears: 5,
      residualValue: '200.00',
      expectedUpdatedAt: current.updatedAt,
      ...changes,
    });
  }

  function editBody(current: Asset, changes: Record<string, unknown>): Record<string, unknown> {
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
    ];
    return {
      ...Object.fromEntries(fields.map((field) => [field, current[field] ?? null])),
      customValues: current['customValues'] ?? {},
      locationId: null,
      departmentId: null,
      expectedUpdatedAt: current.updatedAt,
      ...changes,
    };
  }

  async function read(id: string): Promise<Asset> {
    return (await manager.get(`${ASSETS}/${id}`)).body as Asset;
  }

  async function auditCount(action: string): Promise<number> {
    return testApp.prisma.auditLog.count({ where: { action } });
  }

  describe('category defaults (DPR-3)', () => {
    it('applies the default life and a cost-based residual at registration (DPR-A01)', async () => {
      const edited = await editCategory(await category(), {
        defaultUsefulLifeYears: 4,
        defaultResidualPercent: '10.00',
      });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({
        defaultUsefulLifeYears: 4,
        defaultResidualPercent: '10.00',
      });

      const created = await asset({ purchaseCost: '1234.56' });

      expect(created).toMatchObject({ usefulLifeYears: 4, residualValue: '123.46' });
    });

    it('leaves the residual empty without a cost, and both empty without defaults (DPR-A02)', async () => {
      expect(await asset({ purchaseCost: undefined })).toMatchObject({
        usefulLifeYears: null,
        residualValue: null,
      });
      await editCategory(await category(), {
        defaultUsefulLifeYears: 3,
        defaultResidualPercent: '5',
      });
      expect(await asset({ purchaseCost: undefined })).toMatchObject({
        usefulLifeYears: 3,
        residualValue: null,
      });
    });

    it('keeps defaults left out of an edit, clears them with null, and refuses out-of-range values (DPR-A10)', async () => {
      await editCategory(await category(), {
        defaultUsefulLifeYears: 6,
        defaultResidualPercent: '12.5',
      });
      const kept = await editCategory(await category(), { name: 'Monitors' });
      expect(kept.body).toMatchObject({
        defaultUsefulLifeYears: 6,
        defaultResidualPercent: '12.50',
      });
      const cleared = await editCategory(await category(), {
        defaultUsefulLifeYears: null,
        defaultResidualPercent: null,
      });
      expect(cleared.body).toMatchObject({
        defaultUsefulLifeYears: null,
        defaultResidualPercent: null,
      });

      for (const changes of [
        { defaultUsefulLifeYears: 0 },
        { defaultUsefulLifeYears: 51 },
        { defaultUsefulLifeYears: 2.5 },
        { defaultResidualPercent: '100.01' },
        { defaultResidualPercent: '-1' },
      ]) {
        const response = await editCategory(await category(), changes);
        expect([response.status, (response.body as { code: string }).code]).toEqual([
          400,
          'VALIDATION_FAILED',
        ]);
      }

      const created = await admin.post(CATEGORIES).send({
        code: 'PRINTER2',
        name: 'Printer two',
        description: null,
        customFieldDefinitions: [],
        defaultUsefulLifeYears: 7,
      });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({
        defaultUsefulLifeYears: 7,
        defaultResidualPercent: null,
      });
    });
  });

  describe('settings and figures', () => {
    it('reads the straight-line figures of a configured asset (DPR-A03)', async () => {
      const current = await asset();
      expect((await settings(manager, current)).status).toBe(200);

      const response = await manager.get(`${ASSETS}/${current.id}/depreciation`);

      expect(response.status).toBe(200);
      const body = response.body as Depreciation;
      expect(body).toMatchObject({
        configured: true,
        missing: [],
        purchaseCost: '1200.00',
        residualValue: '200.00',
        usefulLifeYears: 5,
        startDate: '2026-01-15',
        endDate: '2031-01-15',
        asOf: today(),
        annualDepreciation: '200.00',
      });
      expect(body.schedule).toHaveLength(5);
      expect(Number(body.bookValue)).toBeGreaterThanOrEqual(200);
      expect(Number(body.bookValue)).toBeLessThanOrEqual(1200);
    });

    it('stores the settings and audits the changed field names once (DPR-A04, DPR-S04)', async () => {
      const current = await asset();

      const response = await settings(manager, current, { residualValue: '150.00' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ usefulLifeYears: 5, residualValue: '150.00' });
      expect(await read(current.id)).toMatchObject({ usefulLifeYears: 5, residualValue: '150.00' });
      const rows = await testApp.prisma.auditLog.findMany({
        where: { action: 'asset.depreciation' },
      });
      expect(rows.map((row) => row.metadata)).toEqual([
        { changedFields: ['usefulLifeYears', 'residualValue'] },
      ]);
      expect(JSON.stringify(rows)).not.toContain('150');
    });

    it('refuses a residual above the cost or without one (DPR-A05, BR-38)', async () => {
      const current = await asset();
      const above = await settings(manager, current, { residualValue: '1200.01' });
      const noCost = await asset({ purchaseCost: undefined });
      const without = await settings(manager, noCost, { residualValue: '1.00' });

      for (const response of [above, without]) {
        expect([response.status, (response.body as { code: string }).code]).toEqual([
          400,
          'INVALID_RESIDUAL_VALUE',
        ]);
      }
      expect(await read(current.id)).toMatchObject({ usefulLifeYears: null, residualValue: null });
      expect((await settings(manager, noCost, { residualValue: null })).status).toBe(200);
    });

    it('refuses an asset edit that cuts the cost below the residual (DPR-A06, DPR-2)', async () => {
      const current = await asset();
      expect((await settings(manager, current)).status).toBe(200);
      const configured = await read(current.id);

      const lower = await manager
        .patch(`${ASSETS}/${current.id}`)
        .send(editBody(configured, { purchaseCost: '199.99' }));
      const cleared = await manager
        .patch(`${ASSETS}/${current.id}`)
        .send(editBody(configured, { purchaseCost: null }));
      const fine = await manager
        .patch(`${ASSETS}/${current.id}`)
        .send(editBody(configured, { name: 'Renamed', purchaseCost: '200.00' }));

      for (const response of [lower, cleared]) {
        expect([response.status, (response.body as { code: string }).code]).toEqual([
          400,
          'INVALID_RESIDUAL_VALUE',
        ]);
      }
      expect(fine.status).toBe(200);
    });

    it('refuses a stale copy and writes nothing when nothing changed (DPR-A07)', async () => {
      const current = await asset();
      const first = await settings(manager, current);
      expect(first.status).toBe(200);

      const stale = await settings(manager, current, { usefulLifeYears: 6 });
      const same = await settings(manager, await read(current.id));

      expect([stale.status, (stale.body as { code: string }).code]).toEqual([409, 'STALE_UPDATE']);
      expect(same.status).toBe(200);
      expect(await auditCount('asset.depreciation')).toBe(1);
    });

    it('lets exactly one of two simultaneous edits of the same copy win (DPR-A07)', async () => {
      const current = await asset();

      const responses = await Promise.all([
        settings(manager, current, { usefulLifeYears: 4 }),
        settings(manager, current, { usefulLifeYears: 6 }),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      expect(await auditCount('asset.depreciation')).toBe(1);
    });

    it('freezes a retired asset and stops its figures at the retirement date (DPR-A08)', async () => {
      const current = await asset();
      expect((await settings(manager, current)).status).toBe(200);
      const retired = await manager.post(`${ASSETS}/${current.id}/retirement`).send({
        reason: 'End of life',
        retirementDate: '2026-07-15',
        expectedUpdatedAt: (await read(current.id)).updatedAt,
      });
      expect(retired.status).toBe(201);

      const refused = await settings(manager, await read(current.id), { usefulLifeYears: 3 });
      const figures = (await manager.get(`${ASSETS}/${current.id}/depreciation`))
        .body as Depreciation;

      expect([refused.status, (refused.body as { code: string }).code]).toEqual([
        409,
        'ASSET_RETIRED',
      ]);
      expect(figures).toMatchObject({
        asOf: '2026-07-15',
        monthsElapsed: 6,
        accumulatedDepreciation: '100.00',
        bookValue: '1100.00',
      });
    });

    it('says what is missing on an unconfigured asset (DPR-A09)', async () => {
      const current = await asset({ purchaseDate: undefined });

      const response = await manager.get(`${ASSETS}/${current.id}/depreciation`);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        configured: false,
        missing: ['purchaseDate', 'usefulLifeYears'],
      });
    });

    it('answers 404 for an unknown asset (DPR-A11)', async () => {
      expect((await manager.get(`${ASSETS}/${UNKNOWN}/depreciation`)).status).toBe(404);
      expect(
        (
          await manager.patch(`${ASSETS}/${UNKNOWN}/depreciation`).send({
            usefulLifeYears: 5,
            residualValue: null,
            expectedUpdatedAt: new Date().toISOString(),
          })
        ).status,
      ).toBe(404);
    });
  });

  describe('security', () => {
    it('lets only depreciation.read and depreciation.manage holders in (DPR-S01, DPR-S02)', async () => {
      const current = await asset();
      for (const role of ['it_support', 'department_manager', 'employee']) {
        const other = await as(role);
        expect((await other.get(`${ASSETS}/${current.id}/depreciation`)).status).toBe(403);
        expect((await settings(other, current)).status).toBe(403);
      }
      const itAgent = await signIn(testApp.server, 'it_support@example.test');
      const monitors = await category();
      const categoryEdit = await itAgent.patch(`${CATEGORIES}/${monitors.id}`).send({
        name: monitors.name,
        description: monitors.description,
        customFieldDefinitions: monitors.customFieldDefinitions,
        defaultUsefulLifeYears: 9,
        expectedUpdatedAt: monitors.updatedAt,
      });
      expect(categoryEdit.status).toBe(403);
      expect((await category()).defaultUsefulLifeYears).toBeNull();
      expect(await read(current.id)).toMatchObject({ usefulLifeYears: null });
      expect(await auditCount('asset.depreciation')).toBe(0);
    });

    it('refuses anonymous, cross-origin, malformed and invalid requests (DPR-S03)', async () => {
      const current = await asset();

      const anonymous = await request(testApp.server).get(`${ASSETS}/${current.id}/depreciation`);
      const crossOrigin = await manager
        .patch(`${ASSETS}/${current.id}/depreciation`)
        .set('Origin', 'https://evil.example')
        .send({ usefulLifeYears: 5, residualValue: null, expectedUpdatedAt: current.updatedAt });
      const malformed = await manager.get(`${ASSETS}/not-a-uuid/depreciation`);
      const invalid = await Promise.all([
        settings(manager, current, { purchaseCost: '1.00' }),
        settings(manager, current, { usefulLifeYears: 0 }),
        settings(manager, current, { usefulLifeYears: 51 }),
        settings(manager, current, { usefulLifeYears: 2.5 }),
        settings(manager, current, { residualValue: '-1' }),
        settings(manager, current, { residualValue: undefined }),
      ]);

      expect(anonymous.status).toBe(401);
      expect(crossOrigin.status).toBe(403);
      expect(malformed.status).toBe(400);
      for (const response of invalid) {
        expect([response.status, (response.body as { code: string }).code]).toEqual([
          400,
          'VALIDATION_FAILED',
        ]);
      }
      expect(await read(current.id)).toMatchObject({ usefulLifeYears: null, residualValue: null });
    });
  });
});
