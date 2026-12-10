import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Field, Select, TextLink } from '@/design-system';
import { ActiveBadge, MasterDataList } from '@/features/master-data/list-page';
import { departmentOptions, locationOptions } from '@/features/master-data/options';
import type { Employee } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { readParam } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Employees · IT Asset Management Register' };

export default async function EmployeesPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.employees.manage']);
  const seesAll = hasAnyPermission(user.permissions, ['employees.read']);
  const [departments, locations] = await Promise.all([departmentOptions(), locationOptions()]);

  return (
    <MasterDataList<Employee>
      title="Employees"
      description={seesAll ? 'Everyone in the organization.' : 'Employees in your department.'}
      caption="Employees"
      apiPath="/employees"
      basePath="/employees"
      newLabel={canManage ? 'New employee' : undefined}
      searchPlaceholder="Code, name or email"
      params={params}
      extraFilterNames={['departmentId', 'locationId']}
      extraFilters={
        <>
          {seesAll ? (
            <Field label="Department">
              {(control) => (
                <Select
                  {...control}
                  name="departmentId"
                  defaultValue={readParam(params, 'departmentId') ?? ''}
                >
                  <option value="">Any</option>
                  {departments.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          <Field label="Location">
            {(control) => (
              <Select
                {...control}
                name="locationId"
                defaultValue={readParam(params, 'locationId') ?? ''}
              >
                <option value="">Any</option>
                {locations.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </>
      }
      rowKey={(row) => row.id}
      columns={[
        { header: 'Code', cell: (row) => row.employeeCode },
        {
          header: 'Name',
          cell: (row) => <TextLink href={`/employees/${row.id}`}>{row.fullName}</TextLink>,
        },
        { header: 'Designation', cell: (row) => row.designation ?? '—', muted: true },
        { header: 'Department', cell: (row) => row.department?.name ?? '—' },
        { header: 'Location', cell: (row) => row.location?.name ?? '—', muted: true },
        { header: 'Status', cell: (row) => <ActiveBadge isActive={row.isActive} /> },
      ]}
    />
  );
}
