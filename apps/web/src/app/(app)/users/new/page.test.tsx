import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, renderPage, reply, userWith } from '@/testing/page-harness';
import NewUserPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const MANAGE = 'admin.users.manage';

const role: Role = { code: 'employee', name: 'Employee', isSystem: true, permissions: [] };

describe('new user page', () => {
  it('shows the create form with the roles to a manager', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), '/roles': [role] });

    await renderPage(NewUserPage());

    expect(screen.getByRole('heading', { name: 'New user' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /Employee/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create user' })).toBeTruthy();
  });

  it('denies a reader without reading roles', async () => {
    const api = mockApi({ '/auth/me': userWith(['users.read']) });

    await renderPage(NewUserPage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
    expect(api.paths).toEqual(['/auth/me']);
  });

  it('denies a manager who cannot read roles', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), '/roles': reply(403, apiError('FORBIDDEN')) });

    await renderPage(NewUserPage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create user' })).toBeNull();
  });
});
