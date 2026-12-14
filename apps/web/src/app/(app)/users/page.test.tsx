import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Page, Role, User } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply, userWith } from '@/testing/page-harness';
import UsersPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000a101';
const MANAGE = 'admin.users.manage';
const READ = 'users.read';
const STAMP = '2026-12-01T10:00:00.000Z';

const account: User = {
  id: ID,
  email: 'casey@example.test',
  isActive: true,
  mustChangePassword: true,
  isLocked: true,
  lastLoginAt: null,
  roles: [
    { code: 'it_admin', name: 'IT administrator' },
    { code: 'employee', name: 'Employee' },
  ],
  employee: null,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const role: Role = {
  code: 'it_admin',
  name: 'IT administrator',
  isSystem: true,
  permissions: [],
};

describe('users list page', () => {
  it('lists users with a role filter and New for a manager who can read roles', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE, 'roles.read']),
      '/users': pageOf([account]),
      '/roles': [role],
    });

    await renderPage(UsersPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'casey@example.test' }).getAttribute('href')).toBe(
      `/users/${ID}`,
    );
    expect(screen.getByRole('cell', { name: 'IT administrator, Employee' })).toBeTruthy();
    expect(screen.getByText('Locked')).toBeTruthy();
    expect(screen.getByText('Password change due')).toBeTruthy();
    expect(screen.getByText('Never')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Role' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'New user' })).toBeTruthy();
  });

  it('hides New and the role filter from a reader, without reading roles', async () => {
    const api = mockApi({
      '/auth/me': userWith([READ]),
      '/users': pageOf([
        {
          ...account,
          isActive: false,
          isLocked: false,
          mustChangePassword: false,
          lastLoginAt: STAMP,
          employee: {
            id: '00000000-0000-4000-8000-00000000e001',
            employeeCode: 'E-001',
            fullName: 'Casey Example',
            designation: null,
            contactNumber: null,
            departmentId: null,
            departmentName: null,
          },
        },
      ]),
    });

    await renderPage(UsersPage({ searchParams: params({}) }));

    expect(screen.getByRole('cell', { name: 'Casey Example' })).toBeTruthy();
    expect(screen.queryByText('Locked')).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Role' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'New user' })).toBeNull();
    expect(api.paths.some((path) => path.startsWith('/roles'))).toBe(false);
  });

  it('leaves out the role filter when the roles cannot be read', async () => {
    mockApi({
      '/auth/me': userWith([READ, 'roles.read']),
      '/users': pageOf([account]),
      '/roles': reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(UsersPage({ searchParams: params({}) }));

    expect(screen.queryByRole('combobox', { name: 'Role' })).toBeNull();
  });

  it('passes the filters and page to the API and pages through the results', async () => {
    const results: Page<User> = { ...pageOf([account]), page: 2, totalItems: 41, totalPages: 3 };
    const api = mockApi({ '/auth/me': userWith([READ]), '/users': results });

    await renderPage(
      UsersPage({
        searchParams: params({
          search: 'casey',
          isActive: 'true',
          roleCode: 'it_admin',
          page: '2',
        }),
      }),
    );

    expect(api.paths).toContain(
      '/users?search=casey&isActive=true&roleCode=it_admin&page=2&pageSize=20',
    );
    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/users?search=casey&isActive=true&roleCode=it_admin&page=3',
    );
  });

  it('says when no users match', async () => {
    mockApi({ '/auth/me': userWith([READ]), '/users': pageOf([]) });

    await renderPage(UsersPage({ searchParams: params({ search: 'nobody' }) }));

    expect(screen.getByText('No users found')).toBeTruthy();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), '/users': reply(403, apiError('FORBIDDEN')) });

    await renderPage(UsersPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
