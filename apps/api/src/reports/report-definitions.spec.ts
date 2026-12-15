import type { AuthContext } from '../common/app-request';
import {
  REPORT_IDS,
  assertDateRange,
  availableReports,
  isReportId,
  reportDefinition,
  reportScope,
} from './report-definitions';

function auth(
  permissions: string[],
  extra: Partial<Pick<AuthContext, 'employeeId' | 'departmentId'>> = {},
): AuthContext {
  return {
    userId: 'user-1',
    email: 'caller@example.test',
    roleCodes: [],
    mustChangePassword: false,
    permissions: new Set(permissions),
    employeeId: extra.employeeId,
    departmentId: extra.departmentId,
  };
}

describe('report definitions', () => {
  it('lists the 14 REQ reports in order, each with columns', () => {
    expect(REPORT_IDS).toEqual([
      'asset-register',
      'assets-by-category',
      'assets-by-department',
      'assets-by-location',
      'assigned-assets',
      'available-assets',
      'allocation-history',
      'return-history',
      'transfer-history',
      'warranty-expiry',
      'amc-expiry',
      'maintenance-history',
      'depreciation',
      'retired-assets',
    ]);
    for (const id of REPORT_IDS) {
      const definition = reportDefinition(id);
      expect(definition.id).toBe(id);
      expect(definition.columns.length).toBeGreaterThan(3);
      expect(definition.columns.some((column) => column.key === 'assetTag')).toBe(true);
    }
  });

  it('recognises only the listed ids (T145)', () => {
    expect(isReportId('asset-register')).toBe(true);
    expect(isReportId('../etc/passwd')).toBe(false);
    expect(isReportId('constructor')).toBe(false);
  });
});

describe('reportScope (RPT-U01, T139)', () => {
  it('gives report readers every report organization-wide', () => {
    for (const id of REPORT_IDS) {
      expect(reportScope(auth(['reports.read']), id)).toEqual({ kind: 'all' });
    }
  });

  it('limits a department reader to the department in every report', () => {
    const departmentReader = auth(['reports.read.department'], { departmentId: 'dept-1' });
    for (const id of REPORT_IDS) {
      expect(reportScope(departmentReader, id)).toEqual({
        kind: 'department',
        departmentId: 'dept-1',
      });
    }
  });

  it('refuses a department reader with no department rather than guess', () => {
    expect(() => reportScope(auth(['reports.read.department']), 'asset-register')).toThrow();
  });

  it('gives maintenance readers the maintenance history only', () => {
    const technician = auth(['reports.maintenance']);
    expect(reportScope(technician, 'maintenance-history')).toEqual({ kind: 'all' });
    expect(() => reportScope(technician, 'asset-register')).toThrow();
  });

  it('refuses callers with no report permission', () => {
    expect(() => reportScope(auth(['assets.read.own']), 'asset-register')).toThrow();
  });
});

describe('availableReports (RPT-U02)', () => {
  it('lists what each permission may run, in REQ order', () => {
    expect(availableReports(auth(['reports.read'])).map((report) => report.id)).toEqual([
      ...REPORT_IDS,
    ]);
    expect(availableReports(auth(['reports.read.department'], { departmentId: 'd' })).length).toBe(
      14,
    );
    expect(availableReports(auth(['reports.maintenance'])).map((report) => report.id)).toEqual([
      'maintenance-history',
    ]);
  });

  it('refuses callers with no report permission', () => {
    expect(() => availableReports(auth(['assets.read']))).toThrow();
  });
});

describe('assertDateRange (RPT-U03)', () => {
  it('accepts open, single and ordered ranges', () => {
    expect(() => {
      assertDateRange(undefined, undefined);
      assertDateRange('2026-01-01', undefined);
      assertDateRange(undefined, '2026-01-01');
      assertDateRange('2026-01-01', '2026-01-01');
    }).not.toThrow();
  });

  it('refuses a start after the end', () => {
    expect(() => {
      assertDateRange('2026-02-01', '2026-01-31');
    }).toThrow();
  });
});
