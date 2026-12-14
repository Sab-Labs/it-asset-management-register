import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { params, renderPage } from '@/testing/page-harness';
import LoginPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('@/features/auth/login-form', () => ({
  LoginForm: ({ returnTo }: { readonly returnTo: string }) => <p>Returns to {returnTo}</p>,
}));

afterEach(() => {
  cleanup();
});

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
});
