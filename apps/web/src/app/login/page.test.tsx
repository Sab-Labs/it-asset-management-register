import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, params, renderPage, reply } from '@/testing/page-harness';
import LoginPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('@/features/auth/login-form', () => ({
  LoginForm: ({ returnTo }: { readonly returnTo: string }) => <p>Returns to {returnTo}</p>,
}));

beforeEach(() => {
  window.sessionStorage.clear();
  mockApi({ '/settings/branding': { logo: null } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LOGO_URL = '/api/v1/settings/logo?v=0123456789abcdef';

describe('login page', () => {
  it('offers sign-in and returns to the requested page afterwards', async () => {
    await renderPage(LoginPage({ searchParams: params({ next: '/assets?page=2' }) }));

    expect(screen.getByRole('heading', { name: 'IT Asset Management Register' })).toBeTruthy();
    expect(screen.getByText('Returns to /assets?page=2')).toBeTruthy();
  });

  it('never returns to another site', async () => {
    await renderPage(LoginPage({ searchParams: params({ next: '//evil.example.test' }) }));

    expect(screen.getByText('Returns to /')).toBeTruthy();
  });

  it('ignores a repeated next parameter', async () => {
    await renderPage(LoginPage({ searchParams: params({ next: ['/assets', '/users'] }) }));

    expect(screen.getByText('Returns to /')).toBeTruthy();
  });

  it('returns to the dashboard when no page was requested', async () => {
    await renderPage(LoginPage({ searchParams: params({}) }));

    expect(screen.getByText('Returns to /')).toBeTruthy();
  });

  it('shows the organization logo when one is set (BRAND-1)', async () => {
    const api = mockApi({
      '/settings/branding': {
        logo: { url: LOGO_URL, contentType: 'image/png', sizeBytes: 100, uploadedAt: '' },
      },
    });

    await renderPage(LoginPage({ searchParams: params({}) }));

    expect(api.paths).toContain('/settings/branding');
    const logo = screen.getByTestId('organization-logo');
    expect(logo.querySelector('img')?.getAttribute('src')).toBe(LOGO_URL);
  });

  it('shows the default mark when no logo is set or the read fails', async () => {
    await renderPage(LoginPage({ searchParams: params({}) }));
    expect(screen.queryByTestId('organization-logo')).toBeNull();
    cleanup();

    mockApi({ '/settings/branding': reply(500, apiError('INTERNAL_ERROR')) });
    await renderPage(LoginPage({ searchParams: params({}) }));
    expect(screen.queryByTestId('organization-logo')).toBeNull();
    expect(screen.getByText('Returns to /')).toBeTruthy();
  });

  it('opens with the splash screen over a page in the brand colour', async () => {
    await renderPage(LoginPage({ searchParams: params({}) }));

    expect(screen.getByTestId('splash-screen')).toBeTruthy();
    expect(screen.getByRole('main').dataset.tone).toBe('brand');
  });
});
