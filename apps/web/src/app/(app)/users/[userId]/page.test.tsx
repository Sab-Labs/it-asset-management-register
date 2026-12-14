import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Role, User } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, params, renderPage, reply, userWith } from '@/testing/page-harness';
import UserPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000a101';
// The id userWith() gives the signed-in user.
const SELF_ID = '00000000-0000-4000-8000-0000000000a1';
const MANAGE = 'admin.users.manage';
const ASSIGN = 'admin.roles.assign';
const STAMP = '2026-12-01T10:00:00.000Z';

const account: User = {
  id: ID,
  email: 'casey@example.test',
  isActive: true,
  mustChangePassword: false,
  isLocked: false,
  lastLoginAt: STAMP,
  roles: [{ code: 'employee', name: 'Employee' }],
  employee: {
    id: '00000000-0000-4000-8000-00000000e001',
    employeeCode: 'E-001',
    fullName: 'Casey Example',
    designation: 'Analyst',
    contactNumber: null,
    departmentId: '00000000-0000-4000-8000-00000000d001',
    departmentName: 'Finance',
  },
  createdAt: STAMP,
  updatedAt: STAMP,
};

const role: Role = { code: 'employee', name: 'Employee', isSystem: true, permissions: [] };

describe('user record page', () => {
  const props = { params: params({ userId: ID }), searchParams: params({}) };

  it('shows every admin panel to a manager who can assign roles', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE, ASSIGN]),
      [`/users/${ID}`]: account,
      '/roles': [role],
    });

    await renderPage(UserPage(props));

    expect(screen.getByRole('heading', { name: 'casey@example.test' })).toBeTruthy();
    expect(screen.getByText('Casey Example')).toBeTruthy();
    expect(screen.getByText('Analyst')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save email' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save roles' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Account status' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reset password' })).toBeTruthy();
    expect(screen.queryByText('User created')).toBeNull();
  });

  it('shows the details read-only to a reader, without reading roles', async () => {
    const api = mockApi({
      '/auth/me': userWith(['users.read']),
      [`/users/${ID}`]: { ...account, employee: null },
    });

    await renderPage(UserPage(props));

    expect(screen.getByText('No employee record linked')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save email' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Roles' })).toBeNull();
    expect(api.paths.some((path) => path.startsWith('/roles'))).toBe(false);
  });

  it('shows only the roles panel to a role assigner', async () => {
    mockApi({ '/auth/me': userWith([ASSIGN]), [`/users/${ID}`]: account, '/roles': [role] });

    await renderPage(UserPage(props));

    expect(screen.getByRole('button', { name: 'Save roles' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save email' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Account status' })).toBeNull();
  });

  it('leaves out the roles panel when no roles can be read', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE, ASSIGN]),
      [`/users/${ID}`]: account,
      '/roles': reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(UserPage(props));

    expect(screen.queryByRole('heading', { name: 'Roles' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save email' })).toBeTruthy();
  });

  it('stops an administrator from changing their own status, roles or password', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE, ASSIGN]),
      [`/users/${SELF_ID}`]: { ...account, id: SELF_ID },
      '/roles': [role],
    });

    await renderPage(UserPage({ params: params({ userId: SELF_ID }), searchParams: params({}) }));

    expect(screen.getByText('You cannot change your own roles.')).toBeTruthy();
    expect(screen.getByText('You cannot change the status of your own account.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reset password' })).toBeNull();
  });

  it('reminds the administrator to hand over the temporary password after creating', async () => {
    mockApi({ '/auth/me': userWith(['users.read']), [`/users/${ID}`]: account });

    await renderPage(
      UserPage({ params: params({ userId: ID }), searchParams: params({ created: '1' }) }),
    );

    expect(screen.getByText('User created')).toBeTruthy();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), [`/users/${ID}`]: reply(403, apiError('FORBIDDEN')) });

    await renderPage(UserPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown user', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      [`/users/${ID}`]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(UserPage(props))).toBe('notFound');
  });
});
