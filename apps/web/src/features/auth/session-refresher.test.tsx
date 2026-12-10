import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockFetchSequence } from '@/testing/fetch-mock';
import { SessionRefresher } from './session-refresher';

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
