import { badRequest, forbidden } from '../common/app-error';
import type { AuthContext } from '../common/app-request';
import type { AssetScope } from '../assets/asset-scope';

/** The 14 REQ Module 14 reports, in the order REQ lists them. */
export const REPORT_IDS = [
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
] as const;

export type ReportId = (typeof REPORT_IDS)[number];

/** How a cell is shown and exported: money and numbers become numbers in Excel. */
export type ColumnType = 'text' | 'date' | 'money' | 'number';

export interface ReportColumn {
  readonly key: string;
  readonly label: string;
  readonly type: ColumnType;
}

export interface ReportDefinition {
  readonly id: ReportId;
  readonly title: string;
  /** What the date filter applies to in this report. */
  readonly dateFilter: string;
  readonly columns: readonly ReportColumn[];
}

/** One row: column key to value. Money is a two-decimal string, dates are YYYY-MM-DD. */
export type ReportRow = Readonly<Record<string, string | number | null>>;

const text = (key: string, label: string): ReportColumn => ({ key, label, type: 'text' });
const date = (key: string, label: string): ReportColumn => ({ key, label, type: 'date' });
const money = (key: string, label: string): ReportColumn => ({ key, label, type: 'money' });
const number = (key: string, label: string): ReportColumn => ({ key, label, type: 'number' });

const TAG = text('assetTag', 'Asset tag');
const NAME = text('name', 'Name');
const CATEGORY = text('category', 'Category');
const STATUS = text('status', 'Status');
const DEPARTMENT = text('department', 'Department');
const LOCATION = text('location', 'Location');
const HOLDER = text('holder', 'Holder');
const PURCHASE_DATE = date('purchaseDate', 'Purchase date');
const PURCHASE_COST = money('purchaseCost', 'Purchase cost');

const BY_PURCHASE = 'Purchase date';

const DEFINITIONS: Readonly<Record<ReportId, Omit<ReportDefinition, 'id'>>> = {
  'asset-register': {
    title: 'Complete asset register',
    dateFilter: BY_PURCHASE,
    columns: [
      TAG,
      NAME,
      CATEGORY,
      STATUS,
      text('condition', 'Condition'),
      text('serialNumber', 'Serial number'),
      DEPARTMENT,
      LOCATION,
      HOLDER,
      PURCHASE_DATE,
      PURCHASE_COST,
      date('warrantyEndDate', 'Warranty end'),
    ],
  },
  'assets-by-category': {
    title: 'Assets by category',
    dateFilter: BY_PURCHASE,
    columns: [CATEGORY, TAG, NAME, STATUS, DEPARTMENT, LOCATION, PURCHASE_COST],
  },
  'assets-by-department': {
    title: 'Assets by department',
    dateFilter: BY_PURCHASE,
    columns: [DEPARTMENT, TAG, NAME, CATEGORY, STATUS, LOCATION, HOLDER],
  },
  'assets-by-location': {
    title: 'Assets by location',
    dateFilter: BY_PURCHASE,
    columns: [LOCATION, TAG, NAME, CATEGORY, STATUS, DEPARTMENT, HOLDER],
  },
  'assigned-assets': {
    title: 'Assigned assets',
    dateFilter: 'Allocation date',
    columns: [
      TAG,
      NAME,
      CATEGORY,
      HOLDER,
      text('holderDepartment', "Holder's department"),
      date('allocatedOn', 'Allocated on'),
      DEPARTMENT,
    ],
  },
  'available-assets': {
    title: 'Available assets',
    dateFilter: BY_PURCHASE,
    columns: [
      TAG,
      NAME,
      CATEGORY,
      text('condition', 'Condition'),
      LOCATION,
      DEPARTMENT,
      PURCHASE_DATE,
    ],
  },
  'allocation-history': {
    title: 'Asset allocation history',
    dateFilter: 'Allocation date',
    columns: [
      date('allocatedOn', 'Allocated on'),
      TAG,
      NAME,
      text('employee', 'Employee'),
      text('employeeDepartment', "Employee's department"),
      text('assignmentStatus', 'Allocation status'),
    ],
  },
  'return-history': {
    title: 'Asset return history',
    dateFilter: 'Return date',
    columns: [
      date('returnedOn', 'Returned on'),
      TAG,
      NAME,
      text('employee', 'Employee'),
      text('conditionAtReturn', 'Condition at return'),
      text('inspectionOutcome', 'Inspection outcome'),
      text('returnStatus', 'Return status'),
    ],
  },
  'transfer-history': {
    title: 'Asset transfer history',
    dateFilter: 'Transfer date',
    columns: [
      date('transferDate', 'Transfer date'),
      TAG,
      NAME,
      text('kind', 'Kind'),
      text('from', 'From'),
      text('to', 'To'),
      text('transferStatus', 'Transfer status'),
    ],
  },
  'warranty-expiry': {
    title: 'Warranty expiry',
    dateFilter: 'Warranty end date',
    columns: [
      date('warrantyEndDate', 'Warranty end'),
      number('daysLeft', 'Days left'),
      TAG,
      NAME,
      CATEGORY,
      DEPARTMENT,
      text('warrantyProvider', 'Warranty provider'),
      STATUS,
    ],
  },
  'amc-expiry': {
    title: 'AMC expiry',
    dateFilter: 'Contract end date',
    columns: [
      date('endDate', 'Contract end'),
      number('daysLeft', 'Days left'),
      TAG,
      NAME,
      text('vendor', 'Vendor'),
      text('contractReference', 'Contract reference'),
      money('cost', 'Contract cost'),
    ],
  },
  'maintenance-history': {
    title: 'Maintenance history',
    dateFilter: 'Date raised',
    columns: [
      date('raisedOn', 'Raised on'),
      TAG,
      NAME,
      text('priority', 'Priority'),
      text('maintenanceStatus', 'Status'),
      text('technician', 'Technician'),
      text('serviceProvider', 'Service provider'),
      money('repairCost', 'Repair cost'),
      date('completionDate', 'Completed on'),
    ],
  },
  depreciation: {
    title: 'Depreciation',
    dateFilter: BY_PURCHASE,
    columns: [
      TAG,
      NAME,
      CATEGORY,
      PURCHASE_DATE,
      PURCHASE_COST,
      number('usefulLifeYears', 'Useful life (years)'),
      money('residualValue', 'Residual value'),
      money('accumulatedDepreciation', 'Accumulated depreciation'),
      money('bookValue', 'Book value'),
    ],
  },
  'retired-assets': {
    title: 'Retired and disposed assets',
    dateFilter: 'Retirement date',
    columns: [
      date('retirementDate', 'Retired on'),
      TAG,
      NAME,
      CATEGORY,
      text('reason', 'Reason'),
      text('disposalMethod', 'Disposal method'),
      date('disposalDate', 'Disposed on'),
      money('disposalValue', 'Disposal value'),
    ],
  },
};

/** Only the listed ids are reports; anything else, including prototype names, is not (T145). */
export function isReportId(value: string): value is ReportId {
  return REPORT_IDS.some((id) => id === value);
}

export function reportDefinition(id: ReportId): ReportDefinition {
  return { id, ...DEFINITIONS[id] };
}

/** The one report IT Support may run (RPT-1). */
const MAINTENANCE_REPORT: ReportId = 'maintenance-history';

/**
 * Which assets a report covers for this caller, from the trusted session only (RPT-1, T139,
 * T140). Organization-wide readers first, then department readers, then the maintenance
 * report for technicians. Null when the caller may not run it, including a department
 * reader with no department, whose scope is unknown.
 */
function resolveReportScope(auth: AuthContext, id: ReportId): AssetScope | null {
  if (auth.permissions.has('reports.read')) {
    return { kind: 'all' };
  }
  if (auth.permissions.has('reports.read.department')) {
    return auth.departmentId === undefined
      ? null
      : { kind: 'department', departmentId: auth.departmentId };
  }
  return auth.permissions.has('reports.maintenance') && id === MAINTENANCE_REPORT
    ? { kind: 'all' }
    : null;
}

/** The scope for one report, or 403. */
export function reportScope(auth: AuthContext, id: ReportId): AssetScope {
  const scope = resolveReportScope(auth, id);
  if (scope === null) {
    throw forbidden();
  }
  return scope;
}

/** The reports this caller may run, in REQ order. Refused when there are none. */
export function availableReports(auth: AuthContext): ReportDefinition[] {
  const ids = REPORT_IDS.filter((id) => resolveReportScope(auth, id) !== null);
  if (ids.length === 0) {
    throw forbidden();
  }
  return ids.map(reportDefinition);
}

/** Dates arrive validated as YYYY-MM-DD, so text order is date order. */
export function assertDateRange(from: string | undefined, to: string | undefined): void {
  if (from !== undefined && to !== undefined && from > to) {
    throw badRequest('INVALID_DATE_RANGE', 'The start date must not be after the end date.');
  }
}
