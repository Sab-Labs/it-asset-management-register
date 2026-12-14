import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { MaintenanceActions } from './maintenance-actions';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/maintenance/m-1',
}));

const NONE = { canAssign: false, canWork: false, canCancel: false };
const BASE = { requestId: 'm-1', technicians: [], today: '2026-12-14' };
const TECHS = [{ value: 'u-it', label: 'Tech Person' }];

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('MaintenanceActions (MNR-F03)', () => {
  it('assigns a technician only after one is chosen', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<MaintenanceActions {...BASE} {...NONE} status="open" canAssign technicians={TECHS} />);

    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm assignment' }));
    expect(screen.getByText('Choose a technician.')).toBeTruthy();
    expect(calls).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Technician'), { target: { value: 'u-it' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm assignment' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/maintenance-requests/m-1/assign',
      method: 'POST',
      body: { technicianId: 'u-it' },
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('offers Reassign once a ticket is assigned', () => {
    render(<MaintenanceActions {...BASE} {...NONE} status="assigned" canAssign />);
    expect(screen.getByRole('button', { name: 'Reassign' })).toBeTruthy();
  });

  it('starts, pauses and resumes work for the technician', async () => {
    const { calls } = mockFetchSequence(
      { status: 200, body: {} },
      { status: 200, body: {} },
      { status: 200, body: {} },
    );
    const { rerender } = render(
      <MaintenanceActions {...BASE} {...NONE} status="assigned" canWork />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start work' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: '/api/v1/maintenance-requests/m-1/start' });

    rerender(<MaintenanceActions {...BASE} {...NONE} status="in_progress" canWork />);
    expect(screen.queryByRole('button', { name: 'Start work' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Wait for parts' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toMatchObject({ url: '/api/v1/maintenance-requests/m-1/pause' });

    rerender(<MaintenanceActions {...BASE} {...NONE} status="pending_parts" canWork />);
    expect(screen.queryByRole('button', { name: 'Complete' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resume work' }));
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2]).toMatchObject({ url: '/api/v1/maintenance-requests/m-1/resume' });
  });

  it('completes only with notes and a well-formed cost', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<MaintenanceActions {...BASE} {...NONE} status="in_progress" canWork />);

    fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
    expect(screen.getByText('Describe what was done.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Resolution notes'), {
      target: { value: ' Replaced fan ' },
    });
    fireEvent.change(screen.getByLabelText('Repair cost'), { target: { value: '12.345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
    expect(screen.getByText('Enter the cost as an amount such as 120.50.')).toBeTruthy();
    expect(calls).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Repair cost'), { target: { value: '120.50' } });
    fireEvent.change(screen.getByLabelText('Service provider'), {
      target: { value: 'Synthetic Repairs' },
    });
    fireEvent.change(screen.getByLabelText('Condition after repair'), {
      target: { value: 'good' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/maintenance-requests/m-1/complete',
      method: 'POST',
      body: {
        completionDate: '2026-12-14',
        resolutionNotes: 'Replaced fan',
        repairCost: '120.50',
        serviceProvider: 'Synthetic Repairs',
        condition: 'good',
      },
    });
  });

  it('completes with only the required fields', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<MaintenanceActions {...BASE} {...NONE} status="in_progress" canWork />);
    fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
    fireEvent.change(screen.getByLabelText('Resolution notes'), { target: { value: 'Fixed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({ completionDate: '2026-12-14', resolutionNotes: 'Fixed' });
  });

  it('cancels with a reason', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(<MaintenanceActions {...BASE} {...NONE} status="open" canCancel />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
    expect(screen.getByText('Enter a reason.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Duplicate ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/maintenance-requests/m-1/cancel',
      method: 'POST',
      body: { reason: 'Duplicate' },
    });
  });

  it('shows a refusal from the server and does not refresh', async () => {
    mockFetchSequence({ status: 409, body: apiError('INVALID_MAINTENANCE_STATE') });
    render(<MaintenanceActions {...BASE} {...NONE} status="assigned" canWork />);

    fireEvent.click(screen.getByRole('button', { name: 'Start work' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('offers nothing when the state or the caller allows nothing', () => {
    const closed = render(
      <MaintenanceActions {...BASE} status="completed" canAssign canWork canCancel />,
    );
    expect(closed.container.innerHTML).toBe('');
    cleanup();
    const reader = render(<MaintenanceActions {...BASE} {...NONE} status="in_progress" />);
    expect(reader.container.innerHTML).toBe('');
  });
});
