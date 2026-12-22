import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetStatus } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { AssetStatusPanel } from './asset-status-panel';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/a-1',
}));

function asset(status: AssetStatus) {
  return { id: 'a-1', status, updatedAt: '2026-12-02T00:00:00.000Z' };
}

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('AssetStatusPanel', () => {
  it('marks an available asset lost with a reason', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<AssetStatusPanel asset={asset('available')} />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark as lost' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Left on a train ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assets/a-1/status',
      method: 'PATCH',
      body: {
        status: 'lost',
        reason: 'Left on a train',
        expectedUpdatedAt: '2026-12-02T00:00:00.000Z',
      },
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('marks a lost asset found', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<AssetStatusPanel asset={asset('lost')} />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark as found' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Found in storage' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toMatchObject({ status: 'available', reason: 'Found in storage' });
  });

  it('closes and clears the form after a change, so the next action starts fresh', async () => {
    mockFetchSequence({ status: 200, body: {} });
    const { rerender } = render(<AssetStatusPanel asset={asset('available')} />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark as lost' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Left on a train' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    expect((await screen.findByRole('status')).textContent).toBe('Status changed.');
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
    expect(screen.queryByLabelText('Reason')).toBeNull();

    // The refreshed page brings the new status: the opposite action is offered, not pre-filled.
    rerender(
      <AssetStatusPanel asset={{ ...asset('lost'), updatedAt: '2026-12-03T00:00:00.000Z' }} />,
    );
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as found' }));
    expect(screen.getByLabelText('Reason')).toHaveProperty('value', '');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('needs a reason before sending anything', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<AssetStatusPanel asset={asset('available')} />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark as lost' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByText('Enter a reason.')).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('explains a refused change', async () => {
    mockFetchSequence({ status: 409, body: apiError('STALE_UPDATE') });
    render(<AssetStatusPanel asset={asset('available')} />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark as lost' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Missing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/Reload the page/);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it.each(['assigned', 'maintenance', 'retired'] as const)(
    'offers no manual change for a %s asset',
    (status) => {
      render(<AssetStatusPanel asset={asset(status)} />);

      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.getByText(/changes through its workflow/)).toBeTruthy();
    },
  );
});
