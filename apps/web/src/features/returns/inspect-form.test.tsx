import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { InspectForm } from './inspect-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/returns/rt-1',
}));

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('InspectForm (RET-F02)', () => {
  it('sends the outcome, condition and notes, then refreshes', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: { id: 'rt-1' } });
    render(<InspectForm returnId="rt-1" />);

    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'maintenance' } });
    fireEvent.change(screen.getByLabelText('Condition found'), { target: { value: 'damaged' } });
    fireEvent.change(screen.getByLabelText('Inspection notes'), {
      target: { value: ' Hinge broken ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record inspection' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/returns/rt-1/inspect',
      method: 'POST',
      body: { outcome: 'maintenance', condition: 'damaged', notes: 'Hinge broken' },
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('asks for notes before marking an asset lost, without calling the API', () => {
    const { calls } = mockFetchSequence();
    render(<InspectForm returnId="rt-1" />);

    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'lost' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record inspection' }));

    expect(screen.getByText('Say what is known when marking the asset lost.')).toBeDefined();
    expect(calls).toHaveLength(0);
  });

  it('shows the API refusal', async () => {
    mockFetchSequence({ status: 409, body: apiError('INVALID_RETURN_STATE') });
    render(<InspectForm returnId="rt-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Record inspection' }));

    expect(await screen.findByText(/already been inspected/i)).toBeDefined();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('never offers Retired as an inspection outcome (RTR-1)', () => {
    render(<InspectForm returnId="rt-1" />);

    expect(screen.queryByRole('option', { name: 'Retired' })).toBeNull();
    expect(
      screen.getAllByRole('option', { name: /Available again|Needs maintenance|Lost/ }),
    ).toHaveLength(3);
  });
});
