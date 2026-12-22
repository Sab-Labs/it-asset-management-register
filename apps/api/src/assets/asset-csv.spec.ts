import { Prisma } from '../generated/prisma/client';
import { csvCell, EXPORT_COLUMNS, exportRow, parseExportColumns, toCsv } from './asset-csv';
import type { AssetRecord } from './asset.repository';

const BOM = '\uFEFF';

function asset(changes: Partial<AssetRecord> = {}): AssetRecord {
  return {
    id: 'a-1',
    assetTag: 'AST-LAPTOP-000001',
    name: 'Synthetic laptop',
    manufacturer: 'Synthetic Corp',
    model: null,
    serialNumber: 'SN-1',
    description: null,
    purchaseDate: new Date('2026-11-30T00:00:00.000Z'),
    purchaseCost: new Prisma.Decimal('1250.5'),
    vendor: null,
    invoiceNumber: null,
    warrantyStartDate: null,
    warrantyEndDate: new Date('2029-11-29T00:00:00.000Z'),
    warrantyProvider: null,
    warrantyReference: null,
    amcDetails: null,
    usefulLifeYears: null,
    residualValue: null,
    departmentId: 'd-1',
    condition: 'GOOD',
    status: 'PENDING_INSPECTION',
    remarks: null,
    customValues: { ramGb: 16 },
    createdAt: new Date('2026-12-01T09:30:00.000Z'),
    updatedAt: new Date('2026-12-01T09:30:00.000Z'),
    category: { id: 'c-1', code: 'LAPTOP', name: 'Laptop', customFieldDefinitions: [] },
    location: { id: 'l-1', name: 'Head office' },
    department: { id: 'd-1', name: 'IT' },
    assignments: [],
    documents: [],
    ...changes,
  };
}

describe('csvCell', () => {
  it('writes plain values as they are, and null or empty as an empty cell', () => {
    expect(csvCell('Laptop 14')).toBe('Laptop 14');
    expect(csvCell('1250.50')).toBe('1250.50');
    expect(csvCell(null)).toBe('');
    expect(csvCell('')).toBe('');
  });

  it.each([
    ['a,b', '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ['line\nbreak', '"line\nbreak"'],
    ['carriage\rreturn', '"carriage\rreturn"'],
  ])('quotes %j as %j', (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  it.each(['=', '+', '-', '@', '\t'])(
    'neutralises a cell starting with %j so spreadsheets do not run it',
    (first) => {
      expect(csvCell(`${first}1+1`)).toBe(`'${first}1+1`);
    },
  );

  it('neutralises a leading carriage return and quotes the result', () => {
    expect(csvCell('\rcmd')).toBe(`"'\rcmd"`);
  });

  it('leaves the same characters alone when they are not first', () => {
    expect(csvCell('a=b+c-d@e')).toBe('a=b+c-d@e');
  });

  it('both neutralises and quotes a formula that holds a comma', () => {
    expect(csvCell('=HYPERLINK("https://evil.example","x")')).toBe(
      `"'=HYPERLINK(""https://evil.example"",""x"")"`,
    );
  });
});

describe('toCsv', () => {
  it('starts with a byte-order mark, uses CRLF and ends with a line break', () => {
    expect(
      toCsv(
        ['Asset tag', 'Name'],
        [
          ['AST-1', 'One'],
          ['AST-2', null],
        ],
      ),
    ).toBe(`${BOM}Asset tag,Name\r\nAST-1,One\r\nAST-2,\r\n`);
  });

  it('writes only the header when there are no rows', () => {
    expect(toCsv(['Asset tag'], [])).toBe(`${BOM}Asset tag\r\n`);
  });
});

describe('parseExportColumns', () => {
  it('gives every column, in the standard order, when none are asked for', () => {
    expect(parseExportColumns(undefined)).toEqual(EXPORT_COLUMNS);
  });

  it('keeps the choice and order the caller gives', () => {
    expect(parseExportColumns('purchaseCost,assetTag')).toEqual(['purchaseCost', 'assetTag']);
  });

  it.each([
    ['an unknown name', 'assetTag,passwordHash'],
    ['a repeated name', 'assetTag,assetTag'],
    ['an empty item', 'assetTag,,name'],
    ['an empty string', ''],
    ['a trailing comma', 'assetTag,'],
    ['an inherited object key', 'constructor'],
  ])('refuses %s', (_label, raw) => {
    expect(parseExportColumns(raw)).toBeNull();
  });

  it('refuses more names than there are columns', () => {
    expect(parseExportColumns([...EXPORT_COLUMNS, 'assetTag'].join(','))).toBeNull();
  });
});

describe('exportRow', () => {
  it('maps an asset to readable cells in the chosen order', () => {
    expect(exportRow(asset(), EXPORT_COLUMNS)).toEqual([
      'AST-LAPTOP-000001',
      'Synthetic laptop',
      'Laptop',
      'Pending inspection',
      'Good',
      'Synthetic Corp',
      null,
      'SN-1',
      '2026-11-30',
      '1250.50',
      null,
      null,
      null,
      '2029-11-29',
      null,
      'Head office',
      'IT',
      null,
      null,
      '2026-12-01T09:30:00.000Z',
    ]);
  });

  it('leaves missing location, department and cost empty', () => {
    expect(
      exportRow(asset({ location: null, department: null, purchaseCost: null }), [
        'location',
        'department',
        'purchaseCost',
      ]),
    ).toEqual([null, null, null]);
  });
});
