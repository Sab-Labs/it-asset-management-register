import type { AssetRecord } from './asset.repository';
import { fromDbCondition, fromDbStatus } from './asset-rules';

/** Columns a caller may export, in the standard order. Custom values are left out (EXP-1). */
export const EXPORT_COLUMNS = [
  'assetTag',
  'name',
  'category',
  'status',
  'condition',
  'manufacturer',
  'model',
  'serialNumber',
  'purchaseDate',
  'purchaseCost',
  'vendor',
  'invoiceNumber',
  'warrantyStartDate',
  'warrantyEndDate',
  'amcDetails',
  'location',
  'department',
  'description',
  'remarks',
  'createdAt',
] as const;

export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

const LABELS: Readonly<Record<ExportColumn, string>> = {
  assetTag: 'Asset tag',
  name: 'Name',
  category: 'Category',
  status: 'Status',
  condition: 'Condition',
  manufacturer: 'Manufacturer',
  model: 'Model',
  serialNumber: 'Serial number',
  purchaseDate: 'Purchase date',
  purchaseCost: 'Purchase cost',
  vendor: 'Vendor',
  invoiceNumber: 'Invoice number',
  warrantyStartDate: 'Warranty start',
  warrantyEndDate: 'Warranty end',
  amcDetails: 'AMC details',
  location: 'Location',
  department: 'Department',
  description: 'Description',
  remarks: 'Remarks',
  createdAt: 'Registered at',
};

const STATUS_LABELS: Readonly<Record<ReturnType<typeof fromDbStatus>, string>> = {
  available: 'Available',
  reserved: 'Reserved',
  assigned: 'Assigned',
  pending_inspection: 'Pending inspection',
  maintenance: 'Maintenance',
  retired: 'Retired',
  lost: 'Lost',
};

const CONDITION_LABELS: Readonly<Record<ReturnType<typeof fromDbCondition>, string>> = {
  new: 'New',
  good: 'Good',
  fair: 'Fair',
  damaged: 'Damaged',
};

/** Tells spreadsheets the file is UTF-8. Written as a code point so it stays visible here. */
const BYTE_ORDER_MARK = String.fromCharCode(0xfeff);

/** Characters that make a spreadsheet treat a cell as a formula (OWASP CSV injection, T71). */
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

/** Prefixes text a spreadsheet would run as a formula with an apostrophe (T71, T142). */
export function neutraliseFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** One cell: neutralised when it could run as a formula, quoted when RFC 4180 requires it. */
export function csvCell(value: string | null): string {
  if (value === null || value === '') return '';
  const safe = neutraliseFormula(value);
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The whole file: a byte-order mark so spreadsheets read UTF-8, CRLF line ends. */
export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | null)[])[],
): string {
  const lines = [header, ...rows].map((cells) => cells.map(csvCell).join(','));
  return `${BYTE_ORDER_MARK}${lines.join('\r\n')}\r\n`;
}

function isExportColumn(value: string): value is ExportColumn {
  return EXPORT_COLUMNS.some((column) => column === value);
}

/** The caller's column choice, or every column. Null when the choice is not acceptable. */
export function parseExportColumns(raw: string | undefined): readonly ExportColumn[] | null {
  if (raw === undefined) return EXPORT_COLUMNS;
  const names = raw.split(',');
  if (names.length > EXPORT_COLUMNS.length || new Set(names).size !== names.length) return null;
  const columns: ExportColumn[] = [];
  for (const name of names) {
    if (!isExportColumn(name)) return null;
    columns.push(name);
  }
  return columns;
}

export function exportHeader(columns: readonly ExportColumn[]): string[] {
  return columns.map((column) => LABELS[column]);
}

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

function cell(asset: AssetRecord, column: ExportColumn): string | null {
  switch (column) {
    case 'category':
      return asset.category.name;
    case 'status':
      return STATUS_LABELS[fromDbStatus(asset.status)];
    case 'condition':
      return CONDITION_LABELS[fromDbCondition(asset.condition)];
    case 'purchaseDate':
    case 'warrantyStartDate':
    case 'warrantyEndDate':
      return dateOnly(asset[column]);
    case 'purchaseCost':
      return asset.purchaseCost === null ? null : asset.purchaseCost.toFixed(2);
    case 'location':
    case 'department':
      return asset[column]?.name ?? null;
    case 'createdAt':
      return asset.createdAt.toISOString();
    default:
      return asset[column];
  }
}

export function exportRow(asset: AssetRecord, columns: readonly ExportColumn[]): (string | null)[] {
  return columns.map((column) => cell(asset, column));
}
