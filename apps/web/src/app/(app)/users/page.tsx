import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Button,
  ButtonLink,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  Input,
  PageHeader,
  Pagination,
  Select,
  TextLink,
} from '@/design-system';
import { AccessDenied } from '@/features/shared/access-denied';
import { UserStatusBadges } from '@/features/users/user-status';
import type { Page, Role, User } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Users · IT Asset Management Register' };

export default async function UsersPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const filters = {
    search: readParam(params, 'search'),
    isActive: readParam(params, 'isActive'),
    roleCode: readParam(params, 'roleCode'),
  };
  const page = readPage(params);
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.users.manage']);
  const canReadRoles = hasAnyPermission(user.permissions, ['roles.read']);

  const [usersResult, rolesResult] = await Promise.all([
    serverGet<Page<User>>(`/users${toQuery({ ...filters, page, pageSize: 20 })}`),
    canReadRoles ? serverGet<readonly Role[]>('/roles') : Promise.resolve(undefined),
  ]);
  const users = pageData(usersResult);
  if (users === null) return <AccessDenied />;
  const roles = rolesResult?.ok === true ? rolesResult.data : [];

  return (
    <>
      <PageHeader
        title="Users"
        description="Accounts that can sign in, with their roles and status."
        actions={
          canManage ? (
            <ButtonLink href="/users/new" variant="primary">
              New user
            </ButtonLink>
          ) : undefined
        }
      />
      <FilterBar method="get" aria-label="Filter users">
        <Field label="Search">
          {(control) => (
            <Input
              {...control}
              name="search"
              type="search"
              defaultValue={filters.search}
              maxLength={100}
              placeholder="Email or name"
            />
          )}
        </Field>
        <Field label="Status">
          {(control) => (
            <Select {...control} name="isActive" defaultValue={filters.isActive ?? ''}>
              <option value="">Any</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>
          )}
        </Field>
        {roles.length === 0 ? null : (
          <Field label="Role">
            {(control) => (
              <Select {...control} name="roleCode" defaultValue={filters.roleCode ?? ''}>
                <option value="">Any</option>
                {roles.map((role) => (
                  <option key={role.code} value={role.code}>
                    {role.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </FilterBar>
      {users.items.length === 0 ? (
        <EmptyState title="No users found" description="Change the filters or add a user." />
      ) : (
        <DataTable
          caption="Users"
          rows={users.items}
          rowKey={(row) => row.id}
          columns={[
            {
              header: 'Email',
              cell: (row) => <TextLink href={`/users/${row.id}`}>{row.email}</TextLink>,
            },
            { header: 'Employee', cell: (row) => row.employee?.fullName ?? '—', muted: true },
            { header: 'Roles', cell: (row) => row.roles.map((role) => role.name).join(', ') },
            { header: 'Status', cell: (row) => <UserStatusBadges user={row} /> },
            { header: 'Last sign-in', cell: (row) => formatDateTime(row.lastLoginAt), muted: true },
          ]}
        />
      )}
      <Pagination
        page={users.page}
        totalPages={users.totalPages}
        totalItems={users.totalItems}
        hrefFor={(target) => `/users${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}
