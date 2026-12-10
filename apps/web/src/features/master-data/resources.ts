import type { FieldSpec, SelectOption } from './form-spec';

// Limits mirror the API's DTOs (docs/input-output.md); the API remains the control.
const CODE_HINT = 'Capital letters, digits, "-" and "_", up to 30 characters. Cannot change later.';

const code = (label: string, name = 'code'): FieldSpec => ({
  name,
  label,
  kind: 'text',
  required: true,
  maxLength: 30,
  hint: CODE_HINT,
  createOnly: true,
  upperCase: true,
});

const name: FieldSpec = {
  name: 'name',
  label: 'Name',
  kind: 'text',
  required: true,
  maxLength: 120,
};

const description: FieldSpec = {
  name: 'description',
  label: 'Description',
  kind: 'textarea',
  maxLength: 500,
  nullable: true,
};

export function departmentFields(managers: readonly SelectOption[]): readonly FieldSpec[] {
  return [
    code('Code'),
    name,
    description,
    {
      name: 'managerEmployeeId',
      label: 'Head of department',
      kind: 'select',
      nullable: true,
      options: managers,
      hint: 'An active employee.',
    },
  ];
}

export const LOCATION_FIELDS: readonly FieldSpec[] = [
  code('Code'),
  name,
  { name: 'address', label: 'Address', kind: 'textarea', maxLength: 500, nullable: true },
];

export const CATEGORY_FIELDS: readonly FieldSpec[] = [code('Code'), name, description];

export interface EmployeeFieldOptions {
  readonly departments: readonly SelectOption[];
  readonly locations: readonly SelectOption[];
  readonly managers: readonly SelectOption[];
  readonly users: readonly SelectOption[];
}

export function employeeFields(options: EmployeeFieldOptions): readonly FieldSpec[] {
  const link = (fieldName: string, label: string, choices: readonly SelectOption[]): FieldSpec => ({
    name: fieldName,
    label,
    kind: 'select',
    nullable: true,
    options: choices,
  });
  return [
    code('Employee code', 'employeeCode'),
    { name: 'fullName', label: 'Full name', kind: 'text', required: true, maxLength: 120 },
    { name: 'email', label: 'Work email', kind: 'email', required: true, maxLength: 254 },
    {
      name: 'contactNumber',
      label: 'Contact number',
      kind: 'tel',
      maxLength: 30,
      nullable: true,
    },
    { name: 'designation', label: 'Designation', kind: 'text', maxLength: 100, nullable: true },
    link('departmentId', 'Department', options.departments),
    link('locationId', 'Location', options.locations),
    link('reportingManagerId', 'Reporting manager', options.managers),
    {
      ...link('userId', 'Sign-in account', options.users),
      hint: 'Links this employee to a user account. One account per employee.',
    },
  ];
}
