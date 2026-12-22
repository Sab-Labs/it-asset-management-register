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
    for (const label of ['Dashboard', 'Assets', 'Users']) {
      expect(within(nav).getByRole('link', { name: label })).toBeTruthy();
    }
    for (const label of ['Assignments', 'Departments', 'Settings']) {
      expect(within(nav).queryByRole('link', { name: label })).toBeNull();
    }
    // Groups with nothing the user may open are left out.
    for (const group of ['Overview', 'Inventory', 'Administration']) {
      expect(within(nav).getByRole('list', { name: group })).toBeTruthy();
    }
    expect(within(nav).queryByRole('list', { name: 'Operations' })).toBeNull();
    // The profile sits with the account's name and sign-out, not in a group.
    const account = screen.getByRole('navigation', { name: 'Account' });
    expect(within(account).getByRole('link', { name: 'My profile' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'My profile' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Sign out' }).length).toBeGreaterThan(0);
  });

  it('shows the unread count beside Notifications, and none when zero or unavailable (NOT-F01)', async () => {
    const nav = (): ReturnType<typeof within> =>
      within(screen.getByRole('navigation', { name: 'Main' }));
    const api = mockApi({
      '/auth/me': userWith(['notifications.read']),
      '/notifications/unread-count': { count: 4 },
    });
    await renderPage(SignedInLayout({ children: body }));
    expect(api.paths).toContain('/notifications/unread-count');
    expect(nav().getByRole('link', { name: 'Notifications (4 unread)' })).toBeTruthy();
    cleanup();

    mockApi({
      '/auth/me': userWith(['notifications.read']),
      '/notifications/unread-count': { count: 0 },
    });
    await renderPage(SignedInLayout({ children: body }));
    expect(nav().getByRole('link', { name: 'Notifications' })).toBeTruthy();
    cleanup();

    mockApi({
      '/auth/me': userWith(['notifications.read']),
      '/notifications/unread-count': reply(503, apiError('SERVICE_UNAVAILABLE')),
    });
    await renderPage(SignedInLayout({ children: body }));
    expect(nav().getByRole('link', { name: 'Notifications' })).toBeTruthy();
  });

  it('asks for no count without notifications.read', async () => {
    const api = mockApi({ '/auth/me': userWith(['assets.read']) });

    await renderPage(SignedInLayout({ children: body }));

    expect(api.paths).not.toContain('/notifications/unread-count');
  });

  it('shows the organization name under the app name', async () => {
    const api = mockApi({
      '/auth/me': userWith(['settings.read']),
      '/settings': { name: 'Northwind Synthetic Ltd' },
    });

    await renderPage(SignedInLayout({ children: body }));

    expect(api.paths).toContain('/settings');
    expect(screen.getByText('Northwind Synthetic Ltd')).toBeTruthy();
    expect(screen.queryByText('Lifecycle and inventory')).toBeNull();
  });

  it('falls back to the tagline when the settings cannot be read', async () => {
    mockApi({
      '/auth/me': userWith(['settings.read']),
      '/settings': reply(503, apiError('SERVICE_UNAVAILABLE')),
    });
    await renderPage(SignedInLayout({ children: body }));
    expect(screen.getByText('Lifecycle and inventory')).toBeTruthy();
    expect(screen.getByText('Page body')).toBeTruthy();
    cleanup();

    const api = mockApi({ '/auth/me': userWith(['assets.read']) });
    await renderPage(SignedInLayout({ children: body }));
    expect(api.paths).not.toContain('/settings');
    expect(screen.getByText('Lifecycle and inventory')).toBeTruthy();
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

  it('shows the organization logo in the sidebar, and the default mark without one (BRAND-1)', async () => {
    const url = '/api/v1/settings/logo?v=0123456789abcdef';
    const api = mockApi({
      '/auth/me': userWith([]),
      '/settings/branding': {
        logo: { url, contentType: 'image/png', sizeBytes: 100, uploadedAt: '' },
      },
    });
    await renderPage(SignedInLayout({ children: body }));
    expect(api.paths).toContain('/settings/branding');
    const marks = screen.getAllByTestId('organization-logo');
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      expect(mark.querySelector('img')?.getAttribute('src')).toBe(url);
    }
    cleanup();

    mockApi({ '/auth/me': userWith([]), '/settings/branding': { logo: null } });
    await renderPage(SignedInLayout({ children: body }));
    expect(screen.queryByTestId('organization-logo')).toBeNull();
    expect(screen.getByText('Page body')).toBeTruthy();
    cleanup();

    // A failed read only costs the logo; the page still loads.
    mockApi({
      '/auth/me': userWith([]),
      '/settings/branding': reply(500, apiError('INTERNAL_ERROR')),
    });
    await renderPage(SignedInLayout({ children: body }));
    expect(screen.queryByTestId('organization-logo')).toBeNull();
    expect(screen.getByText('Page body')).toBeTruthy();
  });
});
