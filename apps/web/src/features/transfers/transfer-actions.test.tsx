import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { TransferActions } from './transfer-actions';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/transfers/t-1',
}));

const NONE = { canApprove: false, canAcknowledge: false, canCancel: false };

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('TransferActions (TRF-F03)', () => {
  it('lets the receiver acknowledge a waiting transfer', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <TransferActions
        transferId="t-1"
        status="pending_acknowledgement"
        {...NONE}
        canAcknowledge
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge receipt' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/transfers/t-1/acknowledge',
      method: 'POST',
      body: undefined,
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('approves, and rejects only with a reason', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} }, { status: 200, body: {} });
    render(<TransferActions transferId="t-1" status="pending_approval" {...NONE} canApprove />);

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: '/api/v1/transfers/t-1/approve', method: 'POST' });

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm rejection' }));
    expect(screen.getByText('Enter a reason.')).toBeDefined();
    expect(calls).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Not needed ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm rejection' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({
      url: '/api/v1/transfers/t-1/reject',
      method: 'POST',
      body: { reason: 'Not needed' },
    });
  });

  it('cancels a waiting transfer with a reason', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<TransferActions transferId="t-1" status="pending_approval" {...NONE} canCancel />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel transfer' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Changed plans' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/transfers/t-1/cancel',
      method: 'POST',
      body: { reason: 'Changed plans' },
    });
  });

  it('offers nothing when the state or the caller allows nothing', () => {
    const { container } = render(
      <TransferActions transferId="t-1" status="completed" canApprove canAcknowledge canCancel />,
    );
    expect(container.innerHTML).toBe('');
    cleanup();
    const waiting = render(
      <TransferActions transferId="t-1" status="pending_acknowledgement" {...NONE} canApprove />,
    );
    expect(waiting.container.innerHTML).toBe('');
  });

  it('shows the API refusal', async () => {
    mockFetchSequence({ status: 409, body: apiError('INVALID_TRANSFER_STATE') });
    render(
      <TransferActions
        transferId="t-1"
        status="pending_acknowledgement"
        {...NONE}
        canAcknowledge
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge receipt' }));

    expect(await screen.findByText(/has changed since you opened it/i)).toBeDefined();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
