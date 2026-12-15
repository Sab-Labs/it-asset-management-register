import { asOfDate, calculateDepreciation } from '../depreciation/depreciation-rules';
import { daysBetween } from '../warranty/warranty-rules';
import type { ReportColumn, ReportRow } from './report-definitions';
import type {
  AmcReportRecord,
  AssetReportRecord,
  AssignmentReportRecord,
  MaintenanceReportRecord,
  ReportRecords,
  RetirementReportRecord,
  ReturnReportRecord,
  TransferReportRecord,
} from './report.repository';

type Cell = string | number | null;

/** A money amount from the database (a Decimal) as two-decimal text. */
interface Money {
  toFixed(digits: number): string;
}

function day(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function dateOnly(value: Date | null): string | null {
  return value === null ? null : day(value);
}

function money(value: Money | null): string | null {
  return value === null ? null : value.toFixed(2);
}

/** 'PENDING_PARTS' → 'Pending parts'. Every enum here is upper snake case. */
export function humanize(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const words = value.toLowerCase().replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function assetRow(asset: AssetReportRecord, today: string): ReportRow {
  const purchaseDate = dateOnly(asset.purchaseDate);
  const warrantyEndDate = dateOnly(asset.warrantyEndDate);
  const depreciation = calculateDepreciation({
    purchaseCost: money(asset.purchaseCost),
    purchaseDate,
    usefulLifeYears: asset.usefulLifeYears,
    residualValue: money(asset.residualValue),
    asOf: asOfDate(today, dateOnly(asset.retirement?.retirementDate ?? null)),
  });
  return {
    assetTag: asset.assetTag,
    name: asset.name,
    category: asset.category.name,
    status: humanize(asset.status),
    condition: humanize(asset.condition),
    serialNumber: asset.serialNumber,
    department: asset.department?.name ?? null,
    location: asset.location?.name ?? null,
    holder: asset.assignments[0]?.employee.fullName ?? null,
    purchaseDate,
    purchaseCost: money(asset.purchaseCost),
    warrantyEndDate,
    warrantyProvider: asset.warrantyProvider,
    daysLeft: warrantyEndDate === null ? null : daysBetween(today, warrantyEndDate),
    usefulLifeYears: asset.usefulLifeYears,
    residualValue: money(asset.residualValue),
    accumulatedDepreciation: depreciation.configured ? depreciation.accumulatedDepreciation : null,
    bookValue: depreciation.configured ? depreciation.bookValue : null,
  };
}

function assignmentRow(assignment: AssignmentReportRecord): ReportRow {
  const employee = assignment.employee.fullName;
  const employeeDepartment = assignment.employee.department?.name ?? null;
  return {
    assetTag: assignment.asset.assetTag,
    name: assignment.asset.name,
    category: assignment.asset.category.name,
    department: assignment.asset.department?.name ?? null,
    holder: employee,
    holderDepartment: employeeDepartment,
    employee,
    employeeDepartment,
    allocatedOn: dateOnly(assignment.allocatedOn),
    assignmentStatus: humanize(assignment.status),
  };
}

function returnRow(record: ReturnReportRecord): ReportRow {
  return {
    returnedOn: dateOnly(record.returnedOn),
    assetTag: record.assignment.asset.assetTag,
    name: record.assignment.asset.name,
    employee: record.assignment.employee.fullName,
    conditionAtReturn: humanize(record.conditionAtReturn),
    inspectionOutcome: humanize(record.inspectionOutcome),
    returnStatus: humanize(record.status),
  };
}

function transferRow(transfer: TransferReportRecord): ReportRow {
  return {
    transferDate: dateOnly(transfer.transferDate),
    assetTag: transfer.asset.assetTag,
    name: transfer.asset.name,
    kind: humanize(transfer.kind),
    // Each kind fills one pair: employees, departments or locations.
    from:
      transfer.fromEmployee?.fullName ??
      transfer.fromDepartment?.name ??
      transfer.fromLocation?.name ??
      null,
    to:
      transfer.toEmployee?.fullName ??
      transfer.toDepartment?.name ??
      transfer.toLocation?.name ??
      null,
    transferStatus: humanize(transfer.status),
  };
}

function amcRow(contract: AmcReportRecord, today: string): ReportRow {
  const endDate = day(contract.endDate);
  return {
    endDate,
    daysLeft: daysBetween(today, endDate),
    assetTag: contract.asset.assetTag,
    name: contract.asset.name,
    vendor: contract.vendor,
    contractReference: contract.contractReference,
    cost: money(contract.cost),
  };
}

function maintenanceRow(request: MaintenanceReportRecord): ReportRow {
  const technician = request.assignedTo;
  return {
    raisedOn: dateOnly(request.createdAt),
    assetTag: request.asset.assetTag,
    name: request.asset.name,
    priority: humanize(request.priority),
    maintenanceStatus: humanize(request.status),
    technician: technician === null ? null : (technician.employee?.fullName ?? technician.email),
    serviceProvider: request.serviceProvider,
    repairCost: money(request.repairCost),
    completionDate: dateOnly(request.completionDate),
  };
}

function retirementRow(retirement: RetirementReportRecord): ReportRow {
  return {
    retirementDate: dateOnly(retirement.retirementDate),
    assetTag: retirement.asset.assetTag,
    name: retirement.asset.name,
    category: retirement.asset.category.name,
    reason: retirement.reason,
    disposalMethod: humanize(retirement.disposalMethod),
    disposalDate: dateOnly(retirement.disposalDate),
    disposalValue: money(retirement.disposalValue),
  };
}

/** Every field the records carry; the report's columns then pick what they show. */
export function toRows(records: ReportRecords, today: string): ReportRow[] {
  switch (records.family) {
    case 'asset':
      return records.records.map((asset) => assetRow(asset, today));
    case 'assignment':
      return records.records.map(assignmentRow);
    case 'return':
      return records.records.map(returnRow);
    case 'transfer':
      return records.records.map(transferRow);
    case 'amc':
      return records.records.map((contract) => amcRow(contract, today));
    case 'maintenance':
      return records.records.map(maintenanceRow);
    case 'retirement':
      return records.records.map(retirementRow);
  }
}

/** Only the report's own columns leave the API. */
export function project(columns: readonly ReportColumn[], row: ReportRow): ReportRow {
  const projected: Record<string, Cell> = {};
  for (const column of columns) {
    projected[column.key] = row[column.key] ?? null;
  }
  return projected;
}
