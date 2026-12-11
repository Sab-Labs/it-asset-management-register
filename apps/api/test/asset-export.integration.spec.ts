import { Logger } from '@nestjs/common';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const PATH = '/api/v1/assets';
const EXPORT = `${PATH}/export`;
const BOM = '\uFEFF';
const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];

/** Supertest buffers text responses; parse the CSV lines without the BOM. */
function lines(text: string): string[] {
  expect(text.startsWith(BOM)).toBe(true);
  const body = text.slice(BOM.length);
  expect(body.endsWith('\r\n')).toBe(true);
  return body.slice(0, -2).split('\r\n');
}

describe('asset export', () => {
  let testApp: TestApp;
  let manager: TestAgent;
  let monitors: { id: string };
  let laptops: { id: string };
  let creatorId: string;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    const user = await createTestUser(testApp.prisma, {
      email: 'am@example.test',
      roleCodes: ['asset_manager'],
    });
    creatorId = user.id;
    manager = await signIn(testApp.server, 'am@example.test');
    monitors = await testApp.prisma.assetCategory.findUniqueOrThrow({
      where: { code: 'MONITOR' },
      select: { id: true },
    });
    laptops = await testApp.prisma.assetCategory.findUniqueOrThrow({
      where: { code: 'LAPTOP' },
      select: { id: true },
    });
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  async function register(changes: Record<string, unknown> = {}): Promise<{ assetTag: string }> {
    const response = await manager
      .post(PATH)
      .send({ name: 'Synthetic monitor', categoryId: monitors.id, condition: 'good', ...changes });
    expect(response.status).toBe(201);
    return response.body as { assetTag: string };
  }

  /** Inserts assets straight into the database, for the row-cap boundary. */
  async function bulk(count: number): Promise<void> {
    await testApp.prisma.asset.createMany({
      data: Array.from({ length: count }, (_unused, index) => ({
        assetTag: `BULK-${String(index).padStart(6, '0')}`,
        name: `Bulk ${String(index)}`,
        categoryId: monitors.id,
        condition: 'NEW' as const,
        status: 'AVAILABLE' as const,
        createdById: creatorId,
      })),
    });
  }

  async function asRole(role: string, departmentId?: string): Promise<TestAgent> {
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

  async function auditRows(): Promise<{ metadata: unknown; actorId: string | null }[]> {
    return testApp.prisma.auditLog.findMany({
      where: { action: 'asset.export' },
      select: { metadata: true, actorId: true },
    });
  }

  describe('GET /assets/export', () => {
    it('sends every asset as a CSV download with safe headers', async () => {
      const first = await register({ purchaseCost: '1250.50', serialNumber: 'SN-1' });
      await register({ name: 'Second monitor' });

      const response = await manager.get(EXPORT);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(response.headers['content-disposition']).toMatch(
        /^attachment; filename="assets-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      const rows = lines(response.text);
      expect(rows[0]).toBe(
        'Asset tag,Name,Category,Status,Condition,Manufacturer,Model,Serial number,Purchase date,Purchase cost,Vendor,Invoice number,Warranty start,Warranty end,AMC details,Location,Department,Description,Remarks,Registered at',
      );
      expect(rows).toHaveLength(3);
      expect(rows[1]).toContain(`${first.assetTag},Synthetic monitor,Monitor,Available,Good`);
      expect(rows[1]).toContain('SN-1');
      expect(rows[1]).toContain('1250.50');
    });

    it('applies the same filters as the list', async () => {
      const wanted = await register({ name: 'Wanted screen' });
      await register({ name: 'Other screen', categoryId: laptops.id, customValues: {} });
      await register({ name: 'Wanted but lost' }).then(async ({ assetTag }) => {
        const asset = await testApp.prisma.asset.findUniqueOrThrow({ where: { assetTag } });
        await testApp.prisma.asset.update({ where: { id: asset.id }, data: { status: 'LOST' } });
      });

      const response = await manager.get(
        `${EXPORT}?search=wanted&status=available&categoryId=${monitors.id}&columns=assetTag`,
      );

      expect(response.status).toBe(200);
      expect(lines(response.text)).toEqual(['Asset tag', wanted.assetTag]);
    });

    it('sends only the chosen columns, in the chosen order', async () => {
      const asset = await register({ purchaseCost: '99.90' });

      const response = await manager.get(`${EXPORT}?columns=purchaseCost,assetTag`);

      expect(lines(response.text)).toEqual(['Purchase cost,Asset tag', `99.90,${asset.assetTag}`]);
    });

    it('neutralises formula cells so a spreadsheet does not run them', async () => {
      const asset = await register({ name: '=HYPERLINK("https://evil.example","x")' });
      await register({ name: '@SUM(1,2)', serialNumber: '+44' });

      const response = await manager.get(`${EXPORT}?columns=assetTag,name,serialNumber`);

      expect(lines(response.text)).toEqual([
        'Asset tag,Name,Serial number',
        `${asset.assetTag},"'=HYPERLINK(""https://evil.example"",""x"")",`,
        expect.stringMatching(/,"'@SUM\(1,2\)",'\+44$/) as unknown as string,
      ]);
    });

    it('sends only the header when nothing matches', async () => {
      const response = await manager.get(`${EXPORT}?search=nothing&columns=assetTag`);

      expect(response.status).toBe(200);
      expect(lines(response.text)).toEqual(['Asset tag']);
    });

    it('exports exactly 5,000 rows, and refuses 5,001 with EXPORT_TOO_LARGE', async () => {
      await bulk(5000);

      const atCap = await manager.get(`${EXPORT}?columns=assetTag`);
      expect(atCap.status).toBe(200);
      expect(lines(atCap.text)).toHaveLength(5001);

      await bulk(0);
      await testApp.prisma.asset.create({
        data: {
          assetTag: 'BULK-EXTRA',
          name: 'One too many',
          categoryId: monitors.id,
          condition: 'NEW',
          status: 'AVAILABLE',
          createdById: creatorId,
        },
      });
      const auditBefore = (await auditRows()).length;

      const overCap = await manager.get(`${EXPORT}?columns=assetTag`);

      expect(overCap.status).toBe(409);
      expect(overCap.body).toMatchObject({ code: 'EXPORT_TOO_LARGE' });
      expect(Object.keys(overCap.body as object).sort()).toEqual(['code', 'message', 'traceId']);
      expect((await auditRows()).length).toBe(auditBefore);
    });

    it.each([
      ['an unknown column', 'columns=assetTag,passwordHash'],
      ['a repeated column', 'columns=assetTag,assetTag'],
      ['an empty column list', 'columns='],
      ['a bad status', 'status=stolen'],
      ['a bad category id', 'categoryId=not-a-uuid'],
      ['paging, which the export does not take', 'page=2'],
      ['an unknown field', 'format=xlsx'],
    ])('refuses %s with VALIDATION_FAILED', async (_label, query) => {
      const response = await manager.get(`${EXPORT}?${query}`);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await auditRows()).toEqual([]);
    });

    it('writes one audit row with the count, columns and filter names, never values', async () => {
      await register({ name: 'Secret project screen' });

      await manager.get(`${EXPORT}?search=secret&status=available&columns=assetTag,name`);

      const rows = await auditRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.metadata).toEqual({
        rowCount: 1,
        columns: ['assetTag', 'name'],
        filters: ['search', 'status'],
      });
      expect(JSON.stringify(rows[0])).not.toContain('secret');
    });

    it('is not mistaken for an asset id', async () => {
      const response = await manager.get(`${EXPORT}?columns=assetTag`);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
    });
  });

  describe('security', () => {
    it.each(ROLE_CODES)('%s trying to export', async (role) => {
      await register();
      const department = await testApp.prisma.department.create({
        data: { code: 'IT', name: 'IT' },
        select: { id: true },
      });
      const caller = await asRole(role, role === 'department_manager' ? department.id : undefined);
      const warn = jest.spyOn(Logger.prototype, 'warn');

      const response = await caller.get(EXPORT);

      const allowed = role === 'super_admin' || role === 'asset_manager';
      expect(response.status).toBe(allowed ? 200 : 403);
      if (!allowed) {
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
        expect(warn.mock.calls.some((call) => JSON.stringify(call).includes('authz.denied'))).toBe(
          true,
        );
        expect(await auditRows()).toEqual([]);
      }
      warn.mockRestore();
    });

    it('refuses anonymous, pending-password and deactivated callers', async () => {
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

      expect((await request(testApp.server).get(EXPORT)).status).toBe(401);
      const pendingResponse = await pending.get(EXPORT);
      expect(pendingResponse.status).toBe(403);
      expect(pendingResponse.body).toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
      expect((await gone.get(EXPORT)).status).toBe(401);
      expect(await auditRows()).toEqual([]);
    });
  });
});
