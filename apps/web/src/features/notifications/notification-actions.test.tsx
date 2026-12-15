import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { MarkAllReadButton, MarkReadButton } from './notification-actions';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/notifications',
}));

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('notification actions (NOT-F03)', () => {
  it('marks one notification read and refreshes the page', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<MarkReadButton notificationId="n-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark read' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: '/api/v1/notifications/n-1/read', method: 'PATCH' });
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('marks all read and refreshes the page', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: { count: 2 } });
    render(<MarkAllReadButton />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: '/api/v1/notifications/read-all', method: 'PATCH' });
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('shows the error and stays on the page when the API refuses', async () => {
    mockFetchSequence({ status: 404, body: apiError('NOT_FOUND') });
    render(<MarkReadButton notificationId="n-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark read' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('sends one request when clicked twice quickly', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: { count: 1 } });
    render(<MarkAllReadButton />);

    const button = screen.getByRole('button', { name: 'Mark all read' });
    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(calls).toHaveLength(1);
  });
});
