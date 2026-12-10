import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/design-system';
import { AccessDenied } from '@/features/shared/access-denied';
import { CreateUserForm } from '@/features/users/create-user-form';
import type { Role } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'New user · IT Asset Management Register' };

export default async function NewUserPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  if (!hasAnyPermission(user.permissions, ['admin.users.manage'])) return <AccessDenied />;
  const roles = pageData(await serverGet<readonly Role[]>('/roles'));
  if (roles === null) return <AccessDenied />;
  return (
    <>
      <PageHeader title="New user" description="Create an account and choose its roles." />
      <Card>
        <CreateUserForm roles={roles} />
      </Card>
    </>
  );
}
