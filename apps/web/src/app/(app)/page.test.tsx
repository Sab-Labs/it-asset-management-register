import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CurrentUser } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, renderPage, reply, userWith } from '@/testing/page-harness';
import DashboardPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

describe('dashboard page', () => {
  it('welcomes the employee and links to what their roles allow', async () => {
    const user: CurrentUser = {
      ...userWith(['assets.read', 'assets.read.own']),
      roles: [
        { code: 'asset_manager', name: 'Asset Manager' },
        { code: 'employee', name: 'Employee' },
      ],
    };
    mockApi({ '/auth/me': user });

    await renderPage(DashboardPage());

    expect(screen.getByRole('heading', { name: 'Welcome, Test Person' })).toBeTruthy();
    expect(screen.getByText('Asset Manager, Employee')).toBeTruthy();
    expect(screen.getByText('Department: Testing')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Assets' }).getAttribute('href')).toBe('/assets');
    expect(screen.getByRole('link', { name: 'My assets' }).getAttribute('href')).toBe('/my-assets');
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'My profile' })).toBeNull();
  });

  it('greets a user without an employee record by email and says nothing else is available', async () => {
    mockApi({ '/auth/me': userWith([], null) });

    await renderPage(DashboardPage());

    expect(screen.getByRole('heading', { name: 'Welcome, person@example.test' })).toBeTruthy();
    expect(screen.queryByText(/^Department:/)).toBeNull();
    expect(screen.getByText('Nothing else is available to your roles yet.')).toBeTruthy();
  });

  it('sends a lost session to sign-in', async () => {
    mockApi({ '/auth/me': reply(401, apiError('UNAUTHENTICATED')) });

    expect(await pageExit(DashboardPage())).toBe('/login');
  });
});
