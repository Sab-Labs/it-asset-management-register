import { neutraliseFormula } from '../assets/asset-csv';
import type { ReportColumn, ReportId, ReportRow } from './report-definitions';
import type { XlsxCell } from './report-xlsx';

export const EXPORT_FORMATS = ['csv', 'xlsx'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** CSV cells are text; csvCell neutralises formulas and quotes them later. */
export function csvCells(columns: readonly ReportColumn[], row: ReportRow): (string | null)[] {
  return columns.map((column) => {
    const value = row[column.key];
    return value === undefined || value === null ? null : String(value);
  });
}

/** Money and counts stay numbers so a spreadsheet can sum them; text is neutralised (T142). */
export function xlsxCells(columns: readonly ReportColumn[], row: ReportRow): XlsxCell[] {
  return columns.map((column) => {
    const value = row[column.key];
    if (value === undefined || value === null) {
      return null;
    }
    if (column.type === 'money' || column.type === 'number') {
      return Number(value);
    }
    return neutraliseFormula(String(value));
  });
}

/** Built from the allow-listed report id and today's date only, never from input (T145). */
export function exportFileName(id: ReportId, today: string, format: ExportFormat): string {
  return `${id}-${today}.${format}`;
}
