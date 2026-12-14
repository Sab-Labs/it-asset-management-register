import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, renderPage, reply, router, userWith } from '@/testing/page-harness';
import ChangePasswordPage from './page';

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

describe('change password page', () => {
  it('lets a user change their password and go back to their profile', async () => {
    mockApi({ '/auth/me': userWith([]) });

    await renderPage(ChangePasswordPage());

    expect(screen.getByRole('heading', { name: 'Change password' })).toBeTruthy();
    expect(screen.getByText('Signed in as person@example.test.')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Change password' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to my profile' }).getAttribute('href')).toBe(
      '/profile',
    );
    expect(screen.queryByText('A new password is required')).toBeNull();
  });

  it('requires a new password without a way around it', async () => {
    mockApi({ '/auth/me': { ...userWith([]), mustChangePassword: true } });

    await renderPage(ChangePasswordPage());

    expect(screen.getByRole('alert').textContent).toContain('A new password is required');
    expect(screen.queryByRole('link', { name: 'Back to my profile' })).toBeNull();
  });

  it('restores an expired session', async () => {
    mockApi({ '/auth/me': reply(401, apiError('UNAUTHENTICATED')) });
    window.sessionStorage.setItem('itam.refreshAttemptAt', String(Date.now()));

    await renderPage(ChangePasswordPage());

    expect(screen.getByText('Restoring your session')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Change password' })).toBeNull();
  });

  it('lets any other failure reach the error page', async () => {
    mockApi({ '/auth/me': reply(500, apiError('INTERNAL')) });

    await expect(ChangePasswordPage()).rejects.toMatchObject({ status: 500 });
  });
});
