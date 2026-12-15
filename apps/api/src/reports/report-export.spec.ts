import { csvCells, exportFileName, xlsxCells } from './report-export';
import type { ReportColumn } from './report-definitions';

const COLUMNS: readonly ReportColumn[] = [
  { key: 'assetTag', label: 'Asset tag', type: 'text' },
  { key: 'bought', label: 'Bought', type: 'date' },
  { key: 'cost', label: 'Cost', type: 'money' },
  { key: 'daysLeft', label: 'Days left', type: 'number' },
];

describe('report export cells', () => {
  it('writes every value as text for CSV, blanks for missing ones', () => {
    expect(
      csvCells(COLUMNS, { assetTag: 'AST-1', bought: '2026-01-15', cost: '1250.00', daysLeft: -3 }),
    ).toEqual(['AST-1', '2026-01-15', '1250.00', '-3']);
    expect(
      csvCells(COLUMNS, { assetTag: 'AST-2', bought: null, cost: null, daysLeft: null }),
    ).toEqual(['AST-2', null, null, null]);
  });

  it('writes money and numbers as numbers for Excel, dates as text', () => {
    expect(
      xlsxCells(COLUMNS, { assetTag: 'AST-1', bought: '2026-01-15', cost: '1250.50', daysLeft: 0 }),
    ).toEqual(['AST-1', '2026-01-15', 1250.5, 0]);
    expect(xlsxCells(COLUMNS, { assetTag: 'AST-2' })).toEqual(['AST-2', null, null, null]);
  });

  it.each(['=1+1', '+SUM(A1)', '-2', '@cmd', '\tTab', '\rReturn'])(
    'neutralises formula-like text %j in Excel cells (RPT-U05, T142)',
    (value) => {
      expect(xlsxCells(COLUMNS, { assetTag: value })[0]).toBe(`'${value}`);
    },
  );

  it('leaves ordinary text alone', () => {
    expect(xlsxCells(COLUMNS, { assetTag: 'Laptop 14"' })[0]).toBe('Laptop 14"');
  });

  it('names the file from the report id and date only (T145)', () => {
    expect(exportFileName('asset-register', '2026-12-15', 'csv')).toBe(
      'asset-register-2026-12-15.csv',
    );
    expect(exportFileName('amc-expiry', '2026-12-15', 'xlsx')).toBe('amc-expiry-2026-12-15.xlsx');
  });
});
