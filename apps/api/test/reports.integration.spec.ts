import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import type { Response } from 'superagent';
import { todayInTimeZone } from '../src/assignments/assignment-rules';
import { calculateDepreciation } from '../src/depreciation/depreciation-rules';
import type { AssetCondition, AssetStatus } from '../src/generated/prisma/enums';
import { addDays } from '../src/warranty/warranty-rules';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';
import { readZip } from './support/zip-reader';

const PATH = '/api/v1/reports';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type Cell = string | number | null;
type Row = Record<string, Cell>;

interface ReportPage {
  id: string;
  title: string;
  dateFilter: string;
  columns: { key: string; label: string; type: string }[];
  rows: Row[];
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

const toDate = (value: string): Date => new Date(`${value}T00:00:00Z`);

/** Collects a binary body, which supertest would otherwise try to parse as text. */
function binary(response: Response, done: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => {
    done(null, Buffer.concat(chunks));
  });
}

describe('reports', () => {
  let testApp: TestApp;
  let itDept: string;
  let hr: string;
  let hq: string;
  let alpha: string;
  let beta: string;
  let am: Caller;
  let dm: Caller;
  let tech: Caller;
  let holder: Caller;
  let other: Caller;
  let employeeCaller: Caller;
  let today: string;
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
            fullName: `Synthetic ${email.split('@')[0] ?? 'x'}`,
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
    name?: string;
    status: AssetStatus;
    condition: AssetCondition;
    categoryId: string;
    departmentId?: string;
    locationId?: string;
    purchaseDate?: string;
    cost?: string;
    warrantyEnd?: string;
    warrantyProvider?: string;
    usefulLifeYears?: number;
    residualValue?: string;
    serialNumber?: string;
  }

  async function asset(tag: string, spec: AssetSpec): Promise<string> {
    const created = await testApp.prisma.asset.create({
      data: {
        assetTag: tag,
        name: spec.name ?? `Synthetic ${tag}`,
        categoryId: spec.categoryId,
        condition: spec.condition,
        status: spec.status,
        departmentId: spec.departmentId ?? null,
        locationId: spec.locationId ?? null,
        purchaseDate: spec.purchaseDate === undefined ? null : toDate(spec.purchaseDate),
        purchaseCost: spec.cost ?? null,
        warrantyEndDate: spec.warrantyEnd === undefined ? null : toDate(spec.warrantyEnd),
        warrantyProvider: spec.warrantyProvider ?? null,
        usefulLifeYears: spec.usefulLifeYears ?? null,
        residualValue: spec.residualValue ?? null,
        serialNumber: spec.serialNumber ?? null,
        createdById: am.userId,
      },
    });
    ids[tag] = created.id;
    return created.id;
  }

  async function view(who: Caller, report: string, query = ''): Promise<ReportPage> {
    const response = await who.agent.get(`${PATH}/${report}${query}`);
    expect(response.status).toBe(200);
    return response.body as ReportPage;
  }

  const tags = (page: ReportPage): Cell[] => page.rows.map((row) => row.assetTag ?? null);

  /**
   * Six assets (R-1 to R-6) across two departments, one location and two categories, with an
   * active and a returned allocation, a return, a department transfer, a repair, an AMC
   * contract and a retirement. Each test's expectations are derived from this set.
   */
  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    today = todayInTimeZone('UTC', new Date());
    itDept = (await testApp.prisma.department.create({ data: { code: 'IT', name: 'IT' } })).id;
    hr = (await testApp.prisma.department.create({ data: { code: 'HR', name: 'HR' } })).id;
    hq = (await testApp.prisma.location.create({ data: { code: 'HQ', name: 'Head office' } })).id;
    alpha = (await testApp.prisma.assetCategory.create({ data: { code: 'RPTA', name: 'Alpha' } }))
      .id;
    beta = (await testApp.prisma.assetCategory.create({ data: { code: 'RPTB', name: 'Beta' } })).id;
    am = await caller('am@example.test', 'asset_manager', undefined);
    dm = await caller('dm@example.test', 'department_manager', itDept);
    tech = await caller('tech@example.test', 'it_support', itDept);
    holder = await caller('holder@example.test', 'employee', itDept);
    other = await caller('other@example.test', 'employee', hr);
    employeeCaller = await caller('emp@example.test', 'employee', hr);

    const r1 = await asset('R-1', {
      status: 'AVAILABLE',
      condition: 'GOOD',
      categoryId: alpha,
      departmentId: itDept,
      locationId: hq,
      purchaseDate: '2026-01-10',
      cost: '100.00',
      warrantyEnd: addDays(today, 10),
      warrantyProvider: 'Provider One',
      usefulLifeYears: 5,
      residualValue: '10.00',
      serialNumber: 'SN-1',
    });
    const r2 = await asset('R-2', {
      status: 'ASSIGNED',
      condition: 'GOOD',
      categoryId: beta,
      departmentId: hr,
      purchaseDate: '2026-02-10',
      cost: '200.00',
    });
    const r3 = await asset('R-3', {
      status: 'RETIRED',
      condition: 'DAMAGED',
      categoryId: alpha,
      departmentId: itDept,
      locationId: hq,
      purchaseDate: '2025-06-01',
      cost: '50.00',
    });
    const r4 = await asset('R-4', {
      status: 'MAINTENANCE',
      condition: 'FAIR',
      categoryId: beta,
      departmentId: hr,
      locationId: hq,
    });
    const r5 = await asset('R-5', {
      status: 'AVAILABLE',
      condition: 'NEW',
      categoryId: alpha,
      purchaseDate: '2026-05-05',
      cost: '300.00',
      warrantyEnd: addDays(today, -5),
    });
    await asset('R-6', {
      name: '=HYPERLINK("x")',
      status: 'LOST',
      condition: 'GOOD',
      categoryId: alpha,
      departmentId: hr,
    });

    // R-2 is held by an IT employee, so the IT department reaches it (ALC-6).
    await testApp.prisma.assetAssignment.create({
      data: {
        assetId: r2,
        employeeId: holder.employeeId ?? '',
        status: 'ACTIVE',
        allocatedOn: toDate('2026-03-01'),
        acknowledgedAt: new Date(),
        conditionAtAllocation: 'GOOD',
        allocatedById: am.userId,
      },
    });
    const returned = await testApp.prisma.assetAssignment.create({
      data: {
        assetId: r1,
        employeeId: other.employeeId ?? '',
        status: 'RETURNED',
        allocatedOn: toDate('2026-01-20'),
        acknowledgedAt: new Date(),
        conditionAtAllocation: 'GOOD',
        allocatedById: am.userId,
      },
    });
    await testApp.prisma.assetReturn.create({
      data: {
        assignmentId: returned.id,
        status: 'COMPLETED',
        returnedOn: toDate('2026-02-01'),
        conditionAtReturn: 'GOOD',
        processedById: am.userId,
        inspectionOutcome: 'AVAILABLE',
        inspectionCondition: 'GOOD',
        inspectedById: am.userId,
        inspectedAt: new Date(),
      },
    });
    await testApp.prisma.assetTransfer.create({
      data: {
        assetId: r2,
        kind: 'DEPARTMENT',
        status: 'COMPLETED',
        transferDate: toDate('2026-03-05'),
        reason: 'Synthetic move',
        fromDepartmentId: hr,
        toDepartmentId: itDept,
        requestedById: am.userId,
        completedAt: new Date(),
      },
    });
    await testApp.prisma.assetMaintenanceRequest.create({
      data: {
        assetId: r4,
        issueDescription: 'Synthetic fault',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        raisedById: am.userId,
        assignedToId: tech.userId,
        serviceProvider: 'FixCo',
        repairCost: '40.00',
        startDate: toDate(today),
        priorAssetStatus: 'AVAILABLE',
      },
    });
    await testApp.prisma.assetAmcContract.create({
      data: {
        assetId: r5,
        vendor: 'Vendor A',
        contractReference: 'AMC-1',
        startDate: toDate('2026-01-01'),
        endDate: toDate(addDays(today, 20)),
        cost: '30.00',
        createdById: am.userId,
      },
    });
    await testApp.prisma.assetRetirement.create({
      data: {
        assetId: r3,
        reason: 'End of life',
        retirementDate: toDate('2026-04-01'),
        disposalMethod: 'SOLD',
        disposalDate: toDate('2026-04-10'),
        disposalValue: '5.00',
        retiredById: am.userId,
      },
    });
  });

  describe('the asset reports (RPT-A01)', () => {
    it('lists the register by tag with every column', async () => {
      const page = await view(am, 'asset-register');
      expect(page.title).toBe('Complete asset register');
      expect(page.dateFilter).toBe('Purchase date');
      expect(tags(page)).toEqual(['R-1', 'R-2', 'R-3', 'R-4', 'R-5', 'R-6']);
      expect(page.rows[0]).toEqual({
        assetTag: 'R-1',
        name: 'Synthetic R-1',
        category: 'Alpha',
        status: 'Available',
        condition: 'Good',
        serialNumber: 'SN-1',
        department: 'IT',
        location: 'Head office',
        holder: null,
        purchaseDate: '2026-01-10',
        purchaseCost: '100.00',
        warrantyEndDate: addDays(today, 10),
      });
      expect(page.rows[1]?.holder).toBe('Synthetic holder');
      expect(page.columns.find((column) => column.key === 'purchaseCost')?.type).toBe('money');
    });

    it('groups by category, department and location, with "none" last', async () => {
      expect(tags(await view(am, 'assets-by-category'))).toEqual([
        'R-1',
        'R-3',
        'R-5',
        'R-6',
        'R-2',
        'R-4',
      ]);
      const byDepartment = await view(am, 'assets-by-department');
      expect(tags(byDepartment)).toEqual(['R-2', 'R-4', 'R-6', 'R-1', 'R-3', 'R-5']);
      expect(byDepartment.rows[5]?.department).toBeNull();
      expect(tags(await view(am, 'assets-by-location'))).toEqual([
        'R-1',
        'R-3',
        'R-4',
        'R-2',
        'R-5',
        'R-6',
      ]);
    });

    it('lists assigned and available assets', async () => {
      const assigned = await view(am, 'assigned-assets');
      expect(assigned.rows).toEqual([
        {
          assetTag: 'R-2',
          name: 'Synthetic R-2',
          category: 'Beta',
          holder: 'Synthetic holder',
          holderDepartment: 'IT',
          allocatedOn: '2026-03-01',
          department: 'HR',
        },
      ]);
      expect(tags(await view(am, 'available-assets'))).toEqual(['R-1', 'R-5']);
    });

    it('calculates depreciation as of today, blank when not configured (RPT-U06, RPT-D02)', async () => {
      const page = await view(am, 'depreciation');
      expect(tags(page)).toEqual(['R-1', 'R-2', 'R-3', 'R-4', 'R-5', 'R-6']);
      const expected = calculateDepreciation({
        purchaseCost: '100.00',
        purchaseDate: '2026-01-10',
        usefulLifeYears: 5,
        residualValue: '10.00',
        asOf: today,
      });
      expect(expected.configured).toBe(true);
      expect(page.rows[0]).toEqual({
        assetTag: 'R-1',
        name: 'Synthetic R-1',
        category: 'Alpha',
        purchaseDate: '2026-01-10',
        purchaseCost: '100.00',
        usefulLifeYears: 5,
        residualValue: '10.00',
        accumulatedDepreciation: expected.configured ? expected.accumulatedDepreciation : null,
        bookValue: expected.configured ? expected.bookValue : null,
      });
      expect(page.rows[1]?.accumulatedDepreciation).toBeNull();
      expect(page.rows[1]?.bookValue).toBeNull();
    });
  });

  describe('the history and expiry reports (RPT-A02, RPT-A03)', () => {
    it('lists allocations, newest first', async () => {
      const page = await view(am, 'allocation-history');
      expect(page.rows).toEqual([
        {
          allocatedOn: '2026-03-01',
          assetTag: 'R-2',
          name: 'Synthetic R-2',
          employee: 'Synthetic holder',
          employeeDepartment: 'IT',
          assignmentStatus: 'Active',
        },
        {
          allocatedOn: '2026-01-20',
          assetTag: 'R-1',
          name: 'Synthetic R-1',
          employee: 'Synthetic other',
          employeeDepartment: 'HR',
          assignmentStatus: 'Returned',
        },
      ]);
    });

    it('lists returns, transfers, repairs and retirements', async () => {
      expect((await view(am, 'return-history')).rows).toEqual([
        {
          returnedOn: '2026-02-01',
          assetTag: 'R-1',
          name: 'Synthetic R-1',
          employee: 'Synthetic other',
          conditionAtReturn: 'Good',
          inspectionOutcome: 'Available',
          returnStatus: 'Completed',
        },
      ]);
      expect((await view(am, 'transfer-history')).rows).toEqual([
        {
          transferDate: '2026-03-05',
          assetTag: 'R-2',
          name: 'Synthetic R-2',
          kind: 'Department',
          from: 'HR',
          to: 'IT',
          transferStatus: 'Completed',
        },
      ]);
      const maintenance = (await view(am, 'maintenance-history')).rows;
      expect(maintenance).toEqual([
        {
          raisedOn: today,
          assetTag: 'R-4',
          name: 'Synthetic R-4',
          priority: 'Medium',
          maintenanceStatus: 'In progress',
          technician: 'Synthetic tech',
          serviceProvider: 'FixCo',
          repairCost: '40.00',
          completionDate: null,
        },
      ]);
      expect((await view(am, 'retired-assets')).rows).toEqual([
        {
          retirementDate: '2026-04-01',
          assetTag: 'R-3',
          name: 'Synthetic R-3',
          category: 'Alpha',
          reason: 'End of life',
          disposalMethod: 'Sold',
          disposalDate: '2026-04-10',
          disposalValue: '5.00',
        },
      ]);
    });

    it('lists warranties and contracts soonest first, with days left', async () => {
      const warranty = await view(am, 'warranty-expiry');
      expect(warranty.rows.map((row) => [row.assetTag, row.daysLeft])).toEqual([
        ['R-5', -5],
        ['R-1', 10],
      ]);
      expect(warranty.rows[1]?.warrantyProvider).toBe('Provider One');
      expect((await view(am, 'amc-expiry')).rows).toEqual([
        {
          endDate: addDays(today, 20),
          daysLeft: 20,
          assetTag: 'R-5',
          name: 'Synthetic R-5',
          vendor: 'Vendor A',
          contractReference: 'AMC-1',
          cost: '30.00',
        },
      ]);
    });
  });

  describe('filters and paging (RPT-A04, RPT-A05, RPT-A09)', () => {
    it('applies each filter, and their combination', async () => {
      expect(tags(await view(am, 'asset-register', `?categoryId=${beta}`))).toEqual(['R-2', 'R-4']);
      expect(tags(await view(am, 'asset-register', '?status=available'))).toEqual(['R-1', 'R-5']);
      expect(tags(await view(am, 'asset-register', `?locationId=${hq}`))).toEqual([
        'R-1',
        'R-3',
        'R-4',
      ]);
      expect(tags(await view(am, 'asset-register', `?departmentId=${itDept}`))).toEqual([
        'R-1',
        'R-3',
      ]);
      expect(
        tags(await view(am, 'asset-register', '?dateFrom=2026-01-01&dateTo=2026-02-28')),
      ).toEqual(['R-1', 'R-2']);
      expect(
        tags(await view(am, 'asset-register', `?categoryId=${alpha}&status=available`)),
      ).toEqual(['R-1', 'R-5']);
    });

    it('filters each report on its own date', async () => {
      expect(tags(await view(am, 'allocation-history', '?dateFrom=2026-02-01'))).toEqual(['R-2']);
      expect(tags(await view(am, 'return-history', '?dateTo=2026-01-31'))).toEqual([]);
      expect(
        tags(await view(am, 'transfer-history', '?dateFrom=2026-03-05&dateTo=2026-03-05')),
      ).toEqual(['R-2']);
      expect(tags(await view(am, 'retired-assets', '?dateFrom=2026-04-02'))).toEqual([]);
      expect(tags(await view(am, 'amc-expiry', `?dateTo=${addDays(today, 19)}`))).toEqual([]);
      expect(tags(await view(am, 'warranty-expiry', `?dateFrom=${today}`))).toEqual(['R-1']);
      expect(tags(await view(am, 'maintenance-history', `?dateFrom=${today}`))).toEqual(['R-4']);
      expect(tags(await view(am, 'maintenance-history', `?dateTo=${addDays(today, -1)}`))).toEqual(
        [],
      );
      expect(tags(await view(am, 'maintenance-history', `?dateTo=${today}`))).toEqual(['R-4']);
      expect(tags(await view(am, 'assigned-assets', '?dateTo=2026-02-28'))).toEqual([]);
    });

    it('pages, with an empty page past the end', async () => {
      const third = await view(am, 'asset-register', '?page=3&pageSize=2');
      expect(tags(third)).toEqual(['R-5', 'R-6']);
      expect([third.page, third.pageSize, third.totalItems, third.totalPages]).toEqual([
        3, 2, 6, 3,
      ]);
      expect(tags(await view(am, 'asset-register', '?page=4&pageSize=2'))).toEqual([]);
    });

    it('refuses a page size over 100', async () => {
      expect((await am.agent.get(`${PATH}/asset-register?pageSize=101`)).status).toBe(400);
    });
  });

  describe('export (RPT-A06 to RPT-A08)', () => {
    it('downloads the filtered report as CSV and audits it (RPT-S06)', async () => {
      const response = await am.agent.get(
        `${PATH}/asset-register/export?format=csv&status=available`,
      );
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('text/csv');
      expect(response.headers['content-disposition']).toBe(
        `attachment; filename="asset-register-${today}.csv"`,
      );
      const lines = response.text.split('\r\n');
      expect(lines[0]).toBe(
        '﻿Asset tag,Name,Category,Status,Condition,Serial number,Department,Location,Holder,Purchase date,Purchase cost,Warranty end',
      );
      expect(lines[1]?.startsWith('R-1,Synthetic R-1,Alpha,Available,')).toBe(true);
      expect(lines[2]?.startsWith('R-5,')).toBe(true);
      expect(lines).toHaveLength(4);

      const audit = await testApp.prisma.auditLog.findMany({ where: { action: 'report.export' } });
      expect(audit).toHaveLength(1);
      expect(audit[0]?.actorId).toBe(am.userId);
      expect(audit[0]?.metadata).toEqual({
        reportId: 'asset-register',
        format: 'csv',
        rowCount: 2,
        filters: ['status'],
      });
      expect(JSON.stringify(audit[0])).not.toContain('available');
    });

    it('downloads the same rows as an Excel workbook', async () => {
      const response = await am.agent
        .get(`${PATH}/asset-register/export?format=xlsx&status=available`)
        .buffer(true)
        .parse(binary);
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain(XLSX);
      expect(response.headers['content-disposition']).toBe(
        `attachment; filename="asset-register-${today}.xlsx"`,
      );
      const body: unknown = response.body;
      expect(Buffer.isBuffer(body)).toBe(true);
      const sheet = readZip(Buffer.isBuffer(body) ? body : Buffer.alloc(0)).find(
        (entry) => entry.name === 'xl/worksheets/sheet1.xml',
      )?.text;
      expect(sheet).toContain('<t>Asset tag</t>');
      expect(sheet).toContain('<t>R-1</t>');
      expect(sheet).toContain('<t>R-5</t>');
      expect(sheet).not.toContain('<t>R-2</t>');
      expect(sheet).toContain('<v>100</v>');
    });

    it('refuses an export over 5,000 rows without auditing it', async () => {
      await testApp.prisma.asset.createMany({
        data: Array.from({ length: 4995 }, (_, index) => ({
          assetTag: `BULK-${String(index)}`,
          name: 'Synthetic bulk',
          categoryId: alpha,
          condition: 'GOOD' as const,
          createdById: am.userId,
        })),
      });
      const response = await am.agent.get(`${PATH}/asset-register/export?format=csv`);
      expect(response.status).toBe(409);
      expect((response.body as { code: string }).code).toBe('EXPORT_TOO_LARGE');
      expect(await testApp.prisma.auditLog.count({ where: { action: 'report.export' } })).toBe(0);
    });
  });

  describe('security', () => {
    it('refuses report permissions a role does not have (RPT-S01)', async () => {
      expect((await employeeCaller.agent.get(PATH)).status).toBe(403);
      expect((await employeeCaller.agent.get(`${PATH}/asset-register`)).status).toBe(403);
      expect(
        (await employeeCaller.agent.get(`${PATH}/asset-register/export?format=csv`)).status,
      ).toBe(403);

      const technicians = await tech.agent.get(PATH);
      expect(technicians.status).toBe(200);
      expect((technicians.body as { id: string }[]).map((report) => report.id)).toEqual([
        'maintenance-history',
      ]);
      expect((await tech.agent.get(`${PATH}/asset-register`)).status).toBe(403);
      expect(tags(await view(tech, 'maintenance-history'))).toEqual(['R-4']);

      const managers = await am.agent.get(PATH);
      expect((managers.body as unknown[]).length).toBe(14);

      const noDepartment = await caller('dm-none@example.test', 'department_manager', undefined);
      expect((await noDepartment.agent.get(`${PATH}/asset-register`)).status).toBe(403);
    });

    it("limits a Department Manager's reports and exports to the department (RPT-S02)", async () => {
      // IT owns R-1 and R-3; an IT employee holds R-2.
      expect(tags(await view(dm, 'asset-register'))).toEqual(['R-1', 'R-2', 'R-3']);
      expect(tags(await view(dm, 'allocation-history'))).toEqual(['R-2', 'R-1']);
      expect(tags(await view(dm, 'maintenance-history'))).toEqual([]);
      // RPT-2: money columns stay for assets in scope.
      expect((await view(dm, 'asset-register')).rows[0]?.purchaseCost).toBe('100.00');
      const csv = await dm.agent.get(`${PATH}/asset-register/export?format=csv`);
      expect(csv.text).toContain('R-3');
      expect(csv.text).not.toContain('R-4');
      expect(csv.text).not.toContain('R-6');
    });

    it('narrows, never widens, with another department as a filter (RPT-S03)', async () => {
      // R-2 belongs to HR but is held in IT, so it stays visible; HR's own R-4 and R-6 do not.
      expect(tags(await view(dm, 'asset-register', `?departmentId=${hr}`))).toEqual(['R-2']);
    });

    it('refuses unknown reports, formats, fields and malformed filters (RPT-S04)', async () => {
      expect((await am.agent.get(`${PATH}/not-a-report`)).status).toBe(404);
      expect((await am.agent.get(`${PATH}/not-a-report/export?format=csv`)).status).toBe(404);
      for (const query of [
        '/asset-register/export?format=pdf',
        '/asset-register/export',
        '/asset-register?foo=1',
        '/asset-register?categoryId=not-a-uuid',
        '/asset-register?dateFrom=2026-13-01',
        '/asset-register?dateFrom=2026-01-01T00:00:00Z',
        '/asset-register?status=gone',
      ]) {
        expect([query, (await am.agent.get(`${PATH}${query}`)).status]).toEqual([query, 400]);
      }
      const reversed = await am.agent.get(
        `${PATH}/asset-register?dateFrom=2026-02-01&dateTo=2026-01-01`,
      );
      expect(reversed.status).toBe(400);
      expect((reversed.body as { code: string }).code).toBe('INVALID_DATE_RANGE');
    });

    it('neutralises formula cells in both formats (RPT-S05)', async () => {
      const csv = await am.agent.get(`${PATH}/asset-register/export?format=csv&status=lost`);
      expect(csv.text).toContain(`R-6,"'=HYPERLINK(""x"")"`);
      const xlsx = await am.agent
        .get(`${PATH}/asset-register/export?format=xlsx&status=lost`)
        .buffer(true)
        .parse(binary);
      const body: unknown = xlsx.body;
      const sheet = readZip(Buffer.isBuffer(body) ? body : Buffer.alloc(0)).find(
        (entry) => entry.name === 'xl/worksheets/sheet1.xml',
      )?.text;
      expect(sheet).toContain("<t>'=HYPERLINK(&quot;x&quot;)</t>");
    });

    it('refuses anonymous and pending-password callers (RPT-S07)', async () => {
      expect((await request(testApp.server).get(`${PATH}/asset-register`)).status).toBe(401);
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['asset_manager'],
        mustChangePassword: true,
      });
      const pending = await signIn(testApp.server, 'pending@example.test');
      expect((await pending.get(`${PATH}/asset-register`)).status).toBe(403);
    });
  });
});
