import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { ChangePasswordForm } from './change-password-form';
import { SessionRefresher } from './session-refresher';
import { SignOutButton } from './sign-out-button';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/users',
}));

beforeEach(() => {
  router.replace.mockReset();
  router.refresh.mockReset();
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ChangePasswordForm', () => {
  function fill(current: string, next: string, confirm: string): void {
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: current } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: next } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: confirm } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  }

  it('stops before calling the API when the confirmation differs', async () => {
    const { calls } = mockFetchSequence({ status: 204 });
    render(<ChangePasswordForm />);
    fill('synthetic-Old-01', 'synthetic-New-Pass-01', 'synthetic-New-Pass-02');
    expect((await screen.findByRole('alert')).textContent).toMatch(/do not match/);
    expect(calls).toHaveLength(0);
  });

  it('sends only the current and new password, then goes to the dashboard', async () => {
    const { calls } = mockFetchSequence({ status: 204 });
    render(<ChangePasswordForm />);
    fill('synthetic-Old-01', 'synthetic-New-Pass-01', 'synthetic-New-Pass-01');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(calls[0]).toEqual({
      url: '/api/v1/auth/change-password',
      method: 'POST',
      body: { currentPassword: 'synthetic-Old-01', newPassword: 'synthetic-New-Pass-01' },
    });
  });

  it('explains a refusal from the API', async () => {
    mockFetchSequence({ status: 400, body: apiError('WEAK_PASSWORD') });
    render(<ChangePasswordForm />);
    fill('synthetic-Old-01', 'password1234', 'password1234');
    expect((await screen.findByRole('alert')).textContent).toMatch(/not a common password/);
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('SessionRefresher', () => {
  it('reloads the page data when the refresh succeeds', async () => {
    const { calls } = mockFetchSequence({ status: 204 });
    render(<SessionRefresher />);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(calls[0]?.url).toBe('/api/v1/auth/refresh');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('goes to sign-in with the return path when the refresh is refused', async () => {
    mockFetchSequence({ status: 401 });
    render(<SessionRefresher />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fusers'));
  });

  it('does not refresh twice within a few seconds, so it cannot loop', async () => {
    window.sessionStorage.setItem('itam.refreshAttemptAt', String(Date.now()));
    const { calls } = mockFetchSequence({ status: 204 });
    render(<SessionRefresher />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fusers'));
    expect(calls).toHaveLength(0);
  });
});

describe('SignOutButton', () => {
  it('logs out and goes to sign-in', async () => {
    const { calls } = mockFetchSequence({ status: 204 });
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
    expect(calls[0]).toMatchObject({ url: '/api/v1/auth/logout', method: 'POST' });
  });

  it('still leaves when the API cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')));
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
  });
});
