import { Prisma } from '../generated/prisma/client';
import { calculateDepreciation } from '../depreciation/depreciation-rules';
import { reportDefinition } from './report-definitions';
import { humanize, project, toRows } from './report-rows';
import type {
  AssetReportRecord,
  MaintenanceReportRecord,
  ReturnReportRecord,
  TransferReportRecord,
} from './report.repository';

const TODAY = '2026-12-15';
const day = (value: string): Date => new Date(`${value}T00:00:00Z`);
const SUMMARY = {
  assetTag: 'AST-1',
  name: 'Laptop',
  category: { name: 'Laptops' },
  department: null,
};

describe('humanize', () => {
  it('turns enum values into words, and keeps a missing value missing', () => {
    expect(humanize('PENDING_PARTS')).toBe('Pending parts');
    expect(humanize('RETURNED_TO_VENDOR')).toBe('Returned to vendor');
    expect(humanize('SOLD')).toBe('Sold');
    expect(humanize(null)).toBeNull();
  });
});

describe('toRows (RPT-U06)', () => {
  const asset: AssetReportRecord = {
    assetTag: 'AST-1',
    name: 'Laptop',
    status: 'RETIRED',
    condition: 'DAMAGED',
    serialNumber: null,
    purchaseDate: day('2024-01-01'),
    purchaseCost: new Prisma.Decimal('1200'),
    usefulLifeYears: 4,
    residualValue: new Prisma.Decimal('0'),
    warrantyEndDate: null,
    warrantyProvider: null,
    category: { name: 'Laptops' },
    department: null,
    location: null,
    assignments: [],
    retirement: { retirementDate: day('2025-01-01') },
  };

  it('stops depreciation at the retirement date and leaves empty fields blank', () => {
    const [row] = toRows({ family: 'asset', records: [asset] }, TODAY);
    const expected = calculateDepreciation({
      purchaseCost: '1200.00',
      purchaseDate: '2024-01-01',
      usefulLifeYears: 4,
      residualValue: '0.00',
      asOf: '2025-01-01',
    });
    expect(expected.configured && expected.bookValue).toBe('900.00');
    expect(row).toMatchObject({
      status: 'Retired',
      condition: 'Damaged',
      department: null,
      location: null,
      holder: null,
      warrantyEndDate: null,
      daysLeft: null,
      bookValue: '900.00',
    });
  });

  it('shows a return still waiting for inspection with no outcome', () => {
    const pending: ReturnReportRecord = {
      returnedOn: day('2026-12-01'),
      conditionAtReturn: 'FAIR',
      inspectionOutcome: null,
      status: 'PENDING_INSPECTION',
      assignment: { asset: SUMMARY, employee: { fullName: 'Synthetic holder' } },
    };
    expect(toRows({ family: 'return', records: [pending] }, TODAY)[0]).toMatchObject({
      inspectionOutcome: null,
      returnStatus: 'Pending inspection',
    });
  });

  it('names both ends of employee and location transfers', () => {
    const base = {
      transferDate: day('2026-12-01'),
      status: 'PENDING_APPROVAL' as const,
      asset: SUMMARY,
      fromEmployee: null,
      toEmployee: null,
      fromDepartment: null,
      toDepartment: null,
      fromLocation: null,
      toLocation: null,
    };
    const toEmployee: TransferReportRecord = {
      ...base,
      kind: 'EMPLOYEE',
      fromEmployee: { fullName: 'Synthetic one' },
      toEmployee: { fullName: 'Synthetic two' },
    };
    const toLocation: TransferReportRecord = {
      ...base,
      kind: 'LOCATION',
      fromLocation: { name: 'Store' },
      toLocation: { name: 'Office' },
    };
    const neither: TransferReportRecord = { ...base, kind: 'LOCATION' };
    expect(
      toRows({ family: 'transfer', records: [toEmployee, toLocation, neither] }, TODAY).map(
        (row) => [row.kind, row.from, row.to, row.transferStatus],
      ),
    ).toEqual([
      ['Employee', 'Synthetic one', 'Synthetic two', 'Pending approval'],
      ['Location', 'Store', 'Office', 'Pending approval'],
      ['Location', null, null, 'Pending approval'],
    ]);
  });

  it('names a technician by email when they have no employee record, and blank when unassigned', () => {
    const request: MaintenanceReportRecord = {
      createdAt: new Date('2026-12-01T23:30:00Z'),
      priority: 'HIGH',
      status: 'OPEN',
      serviceProvider: null,
      repairCost: null,
      completionDate: null,
      asset: SUMMARY,
      assignedTo: { email: 'tech@example.test', employee: null },
    };
    const rows = toRows(
      { family: 'maintenance', records: [request, { ...request, assignedTo: null }] },
      TODAY,
    );
    expect(rows.map((row) => row.technician)).toEqual(['tech@example.test', null]);
    expect(rows[0]).toMatchObject({ raisedOn: '2026-12-01', repairCost: null, priority: 'High' });
  });
});

describe('project', () => {
  it("keeps only the report's columns, blank when a value is missing", () => {
    const columns = reportDefinition('amc-expiry').columns;
    const row = project(columns, { assetTag: 'AST-1', extra: 'dropped' });
    expect(Object.keys(row)).toEqual(columns.map((column) => column.key));
    expect(row.assetTag).toBe('AST-1');
    expect(row.vendor).toBeNull();
    expect(row).not.toHaveProperty('extra');
  });
});
