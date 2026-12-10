import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Alert, ButtonLink, Card, Columns, DetailList, PageHeader } from '@/design-system';
import { AccessDenied } from '@/features/shared/access-denied';
import {
  EditEmailPanel,
  ResetPasswordPanel,
  RolesPanel,
  StatusPanel,
} from '@/features/users/user-admin-panels';
import { UserStatusBadges } from '@/features/users/user-status';
import type { Role, User } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readParam } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'User · IT Asset Management Register' };

interface UserPageProps {
  readonly params: Promise<{ readonly userId: string }>;
  readonly searchParams: Promise<SearchParams>;
}

export default async function UserPage({
  params,
  searchParams,
}: UserPageProps): Promise<ReactNode> {
  const { userId } = await params;
  const justCreated = readParam(await searchParams, 'created') === '1';
  const me = await requireCurrentUser();
  const canManage = hasAnyPermission(me.permissions, ['admin.users.manage']);
  const canAssignRoles = hasAnyPermission(me.permissions, ['admin.roles.assign']);

  const [userResult, rolesResult] = await Promise.all([
    serverGet<User>(`/users/${encodeURIComponent(userId)}`),
    canAssignRoles ? serverGet<readonly Role[]>('/roles') : Promise.resolve(undefined),
  ]);
  const user = pageData(userResult);
  if (user === null) return <AccessDenied />;
  const roles = rolesResult?.ok === true ? rolesResult.data : [];
  const isSelf = user.id === me.id;

  return (
    <>
      <PageHeader
        title={user.email}
        description={user.employee?.fullName ?? 'No employee record linked'}
        actions={<ButtonLink href="/users">Back to users</ButtonLink>}
      />
      {justCreated ? (
        <Alert tone="success" title="User created">
          Give the temporary password to the user directly. They must change it at first sign-in.
        </Alert>
      ) : null}
      <Card title="Details">
        <DetailList
          items={[
            { label: 'Status', value: <UserStatusBadges user={user} /> },
            { label: 'Roles', value: user.roles.map((role) => role.name).join(', ') },
            { label: 'Employee code', value: user.employee?.employeeCode ?? '—' },
            { label: 'Department', value: user.employee?.departmentName ?? '—' },
            { label: 'Designation', value: user.employee?.designation ?? '—' },
            { label: 'Last sign-in', value: formatDateTime(user.lastLoginAt) },
            { label: 'Created', value: formatDateTime(user.createdAt) },
          ]}
        />
      </Card>
      {canManage || canAssignRoles ? (
        // Panels read updatedAt from props on each submit, so a refresh keeps them current.
        <Columns>
          {canManage ? <EditEmailPanel user={user} /> : null}
          {canAssignRoles && roles.length > 0 ? (
            <RolesPanel user={user} roles={roles} isSelf={isSelf} />
          ) : null}
          {canManage ? <StatusPanel user={user} isSelf={isSelf} /> : null}
          {canManage && !isSelf ? <ResetPasswordPanel user={user} /> : null}
        </Columns>
      ) : null}
    </>
  );
}
