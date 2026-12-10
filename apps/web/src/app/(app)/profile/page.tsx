import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ButtonLink, Card, Columns, DetailList, PageHeader, Text } from '@/design-system';
import { AccessDenied } from '@/features/shared/access-denied';
import { ContactNumberForm } from '@/features/users/contact-number-form';
import { UserStatusBadges } from '@/features/users/user-status';
import type { User } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { formatDateTime } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My profile · IT Asset Management Register' };

export default async function ProfilePage(): Promise<ReactNode> {
  const profile = pageData(await serverGet<User>('/profile'));
  if (profile === null) return <AccessDenied />;
  const employee = profile.employee;

  return (
    <>
      <PageHeader
        title="My profile"
        description="Your account and employee details."
        actions={<ButtonLink href="/change-password">Change password</ButtonLink>}
      />
      <Columns>
        <Card title="Account">
          <DetailList
            items={[
              { label: 'Email', value: profile.email },
              { label: 'Status', value: <UserStatusBadges user={profile} /> },
              { label: 'Roles', value: profile.roles.map((role) => role.name).join(', ') },
              { label: 'Last sign-in', value: formatDateTime(profile.lastLoginAt) },
            ]}
          />
        </Card>
        <Card title="Employee record">
          {employee === null ? (
            <Text muted>
              No employee record is linked to your account. Ask an administrator to link one.
            </Text>
          ) : (
            <DetailList
              items={[
                { label: 'Name', value: employee.fullName },
                { label: 'Employee code', value: employee.employeeCode },
                { label: 'Department', value: employee.departmentName ?? '—' },
                { label: 'Designation', value: employee.designation ?? '—' },
              ]}
            />
          )}
        </Card>
      </Columns>
      {employee === null ? null : (
        <Card title="Contact details" description="The only details you can change yourself.">
          <ContactNumberForm current={employee.contactNumber} />
        </Card>
      )}
    </>
  );
}
