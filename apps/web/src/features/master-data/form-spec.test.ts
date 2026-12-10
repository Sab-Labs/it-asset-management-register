import { describe, expect, it, vi } from 'vitest';
import { buildBody, initialValues, toOptions } from './form-spec';
import type { FieldSpec } from './form-spec';
import { CATEGORY_FIELDS, LOCATION_FIELDS, departmentFields, employeeFields } from './resources';

vi.mock('@/lib/server-api', () => ({ serverGet: vi.fn() }));

const FIELDS: readonly FieldSpec[] = [
  { name: 'code', label: 'Code', kind: 'text', createOnly: true },
  { name: 'name', label: 'Name', kind: 'text' },
  { name: 'description', label: 'Description', kind: 'textarea', nullable: true },
];

describe('buildBody', () => {
  it('trims values and sends empty nullable fields as null', () => {
    expect(
      buildBody(FIELDS, { code: ' HQ ', name: ' Head office ', description: '  ' }, 'create'),
    ).toEqual({ code: 'HQ', name: 'Head office', description: null });
  });

  it('leaves out create-only fields when updating', () => {
    expect(buildBody(FIELDS, { code: 'HQ', name: 'A', description: 'B' }, 'update')).toEqual({
      name: 'A',
      description: 'B',
    });
  });

  it('sends only described fields, so nothing else can reach the API', () => {
    expect(buildBody(FIELDS, { name: 'A', isActive: 'false', isSystem: 'true' }, 'update')).toEqual(
      { name: 'A', description: null },
    );
  });

  it('keeps an empty required field as an empty string for the API to refuse', () => {
    expect(buildBody(FIELDS, {}, 'create')).toEqual({ code: '', name: '', description: null });
  });
});

describe('initialValues', () => {
  it('uses string values from the record and blanks for anything else', () => {
    expect(
      initialValues(FIELDS, { code: 'HQ', name: 'Head', description: null, extra: 3 }),
    ).toEqual({ code: 'HQ', name: 'Head', description: '' });
  });

  it('is blank without a record', () => {
    expect(initialValues(FIELDS)).toEqual({ code: '', name: '', description: '' });
  });
});

describe('toOptions', () => {
  it('maps records to value and label', () => {
    expect(
      toOptions(
        [{ id: '1', n: 'One' }],
        (r) => r.id,
        (r) => r.n,
      ),
    ).toEqual([{ value: '1', label: 'One' }]);
  });
});

describe('resource field specs', () => {
  const names = (fields: readonly FieldSpec[]): readonly string[] => fields.map((f) => f.name);

  it('match the API request fields', () => {
    expect(names(LOCATION_FIELDS)).toEqual(['code', 'name', 'address']);
    expect(names(CATEGORY_FIELDS)).toEqual(['code', 'name', 'description']);
    expect(names(departmentFields([]))).toEqual([
      'code',
      'name',
      'description',
      'managerEmployeeId',
    ]);
    expect(
      names(employeeFields({ departments: [], locations: [], managers: [], users: [] })),
    ).toEqual([
      'employeeCode',
      'fullName',
      'email',
      'contactNumber',
      'designation',
      'departmentId',
      'locationId',
      'reportingManagerId',
      'userId',
    ]);
  });

  it('make codes create-only and links nullable', () => {
    const fields = employeeFields({ departments: [], locations: [], managers: [], users: [] });
    expect(fields.find((f) => f.name === 'employeeCode')?.createOnly).toBe(true);
    for (const link of ['departmentId', 'locationId', 'reportingManagerId', 'userId']) {
      expect(fields.find((f) => f.name === link)?.nullable).toBe(true);
    }
  });
});
