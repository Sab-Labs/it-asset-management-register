import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { AssignmentActions } from './assignment-actions';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assignments/as-1',
}));

const NONE = { canApprove: false, canAcknowledge: false, canCancel: false };

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('AssignmentActions', () => {
  it('acknowledges a pending allocation for its holder (ALC-F03)', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <AssignmentActions
        assignmentId="as-1"
        status="pending_acknowledgement"
        {...NONE}
        canAcknowledge
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge receipt' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assignments/as-1/acknowledge',
      method: 'POST',
      body: undefined,
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('approves, and rejects only with a reason (ALC-F04)', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} }, { status: 200, body: {} });
    render(
      <AssignmentActions assignmentId="as-1" status="pending_approval" {...NONE} canApprove />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: '/api/v1/assignments/as-1/approve', method: 'POST' });

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm rejection' }));
    expect(screen.getByText('Enter a reason.')).toBeDefined();
    expect(calls).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Not budgeted ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm rejection' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({
      url: '/api/v1/assignments/as-1/reject',
      method: 'POST',
      body: { reason: 'Not budgeted' },
    });
  });

  it('cancels a pending allocation with a reason (ALC-F02)', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <AssignmentActions
        assignmentId="as-1"
        status="pending_acknowledgement"
        {...NONE}
        canCancel
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel allocation' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Wrong person' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assignments/as-1/cancel',
      method: 'POST',
      body: { reason: 'Wrong person' },
    });
  });

  it('shows the API refusal', async () => {
    mockFetchSequence({ status: 409, body: apiError('INVALID_ASSIGNMENT_STATE') });
    render(
      <AssignmentActions
        assignmentId="as-1"
        status="pending_acknowledgement"
        {...NONE}
        canAcknowledge
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge receipt' }));

    expect(await screen.findByText(/changed since you opened it/i)).toBeDefined();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it.each([
    [
      'an approval to a non-approver',
      'pending_approval',
      { canAcknowledge: true, canCancel: false },
    ],
    ['anything once active', 'active', { canApprove: true, canAcknowledge: true, canCancel: true }],
  ] as const)('offers nothing for %s', (_label, status, flags) => {
    render(<AssignmentActions assignmentId="as-1" status={status} {...NONE} {...flags} />);
    if (status === 'pending_approval') {
      expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Acknowledge receipt' })).toBeNull();
    } else {
      expect(screen.queryAllByRole('button')).toHaveLength(0);
    }
  });
});
