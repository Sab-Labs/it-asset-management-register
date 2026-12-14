import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, renderPage, reply, router, userWith } from '@/testing/page-harness';
import SignedInLayout from './layout';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

beforeEach(() => {
  router.replace.mockReset();
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

const body = <p>Page body</p>;

describe('signed-in layout', () => {
  it('wraps the page in the shell with only the links the user may use', async () => {
    mockApi({
      '/auth/me': {
        ...userWith(['assets.read', 'users.read']),
        roles: [
          { code: 'asset_manager', name: 'Asset Manager' },
          { code: 'auditor', name: 'Auditor' },
        ],
      },
    });

    await renderPage(SignedInLayout({ children: body }));

    expect(screen.getByText('Page body')).toBeTruthy();
    expect(screen.getByText('Test Person')).toBeTruthy();
    expect(screen.getByText('Asset Manager, Auditor')).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const label of ['Dashboard', 'Assets', 'Users', 'My profile']) {
      expect(within(nav).getByRole('link', { name: label })).toBeTruthy();
    }
    for (const label of ['Assignments', 'Departments', 'Settings']) {
      expect(within(nav).queryByRole('link', { name: label })).toBeNull();
    }
    expect(screen.getAllByRole('button', { name: 'Sign out' }).length).toBeGreaterThan(0);
  });

  it('labels a user without an employee record by email', async () => {
    mockApi({ '/auth/me': userWith([], null) });

    await renderPage(SignedInLayout({ children: body }));

    expect(screen.getByText('person@example.test')).toBeTruthy();
  });

  it('sends a user who must change their password to that page first', async () => {
    mockApi({ '/auth/me': { ...userWith([]), mustChangePassword: true } });

    expect(await pageExit(SignedInLayout({ children: body }))).toBe('/change-password');
  });

  it('restores an expired session instead of showing the page', async () => {
    mockApi({ '/auth/me': reply(401, apiError('UNAUTHENTICATED')) });
    // A recent refresh attempt makes the refresher go straight to sign-in, without a request.
    window.sessionStorage.setItem('itam.refreshAttemptAt', String(Date.now()));

    await renderPage(SignedInLayout({ children: body }));

    expect(screen.getByText('Restoring your session')).toBeTruthy();
    expect(screen.queryByText('Page body')).toBeNull();
    expect(router.replace).toHaveBeenCalledWith('/login?next=%2F');
  });

  it('lets any other failure reach the error page', async () => {
    mockApi({ '/auth/me': reply(503, apiError('SERVICE_UNAVAILABLE')) });

    await expect(SignedInLayout({ children: body })).rejects.toMatchObject({ status: 503 });
  });
});
