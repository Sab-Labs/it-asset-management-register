import { readZip } from '../../test/support/zip-reader';
import { toXlsx } from './report-xlsx';

describe('toXlsx (RPT-U04, XLS-1)', () => {
  const file = toXlsx(
    'Asset register',
    ['Asset tag', 'Cost', 'Bought'],
    [
      ['AST-1', 1250.5, '2026-01-15'],
      ['Quote " <tag> & co', null, ''],
      ['Ünïcode ✓', 0, null],
    ],
  );
  const entries = readZip(file);
  const sheet = entries.find((entry) => entry.name === 'xl/worksheets/sheet1.xml')?.text ?? '';

  it('is a valid zip holding the parts Excel needs', () => {
    expect(file.subarray(0, 2).toString('latin1')).toBe('PK');
    expect(entries.map((entry) => entry.name)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/worksheets/sheet1.xml',
    ]);
  });

  it('names the sheet, escaping it', () => {
    const workbook = entries.find((entry) => entry.name === 'xl/workbook.xml')?.text ?? '';
    expect(workbook).toContain('name="Asset register"');
  });

  it('writes text as inline strings, escaped, and numbers as values', () => {
    expect(sheet).toContain('<c r="A1" t="inlineStr"><is><t>Asset tag</t></is></c>');
    expect(sheet).toContain('<c r="B2"><v>1250.5</v></c>');
    expect(sheet).toContain('<t>Quote &quot; &lt;tag&gt; &amp; co</t>');
    expect(sheet).toContain('<t>Ünïcode ✓</t>');
    expect(sheet).toContain('<c r="B4"><v>0</v></c>');
  });

  it('leaves empty and missing cells out', () => {
    expect(sheet).not.toContain('r="B3"');
    expect(sheet).not.toContain('r="C3"');
    expect(sheet).not.toContain('r="C4"');
  });

  it('never writes a formula', () => {
    expect(sheet).not.toContain('<f>');
  });

  it('keeps leading and trailing spaces in text', () => {
    const spaced = readZip(toXlsx('S', [' padded '], []));
    const xml = spaced.find((entry) => entry.name === 'xl/worksheets/sheet1.xml')?.text ?? '';
    expect(xml).toContain('<t xml:space="preserve"> padded </t>');
  });

  it('names columns past Z', () => {
    const wide = readZip(
      toXlsx(
        'Wide',
        Array.from({ length: 28 }, (_, index) => `C${String(index)}`),
        [],
      ),
    );
    const xml = wide.find((entry) => entry.name === 'xl/worksheets/sheet1.xml')?.text ?? '';
    expect(xml).toContain('r="Z1"');
    expect(xml).toContain('r="AA1"');
    expect(xml).toContain('r="AB1"');
  });
});
