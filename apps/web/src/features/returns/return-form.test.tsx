import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { ReturnForm } from './return-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assignments/as-1',
}));

function renderForm() {
  return render(<ReturnForm assignmentId="as-1" today="2026-12-11" allocatedOn="2026-12-01" />);
}

beforeEach(() => {
  router.push.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('ReturnForm (RET-F01)', () => {
  it('sends the return with trimmed notes and opens the new record', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: { id: 'rt-9' } });
    renderForm();

    fireEvent.change(screen.getByLabelText('Condition at return'), { target: { value: 'fair' } });
    fireEvent.change(screen.getByLabelText('Missing items'), { target: { value: ' Charger ' } });
    fireEvent.change(screen.getByLabelText('Damage'), { target: { value: 'Scratched lid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Complete return' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/returns',
      method: 'POST',
      body: {
        assignmentId: 'as-1',
        returnedOn: '2026-12-11',
        condition: 'fair',
        missingItems: 'Charger',
        damageNotes: 'Scratched lid',
      },
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/returns/rt-9'));
  });

  it('limits the date to the allocation day and today', () => {
    renderForm();

    const date = screen.getByLabelText('Return date');
    expect(date.getAttribute('min')).toBe('2026-12-01');
    expect(date.getAttribute('max')).toBe('2026-12-11');
  });

  it('shows the API refusal and stays on the page', async () => {
    mockFetchSequence({ status: 403, body: apiError('SELF_RETURN') });
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'Complete return' }));

    expect(await screen.findByText(/asset you held/i)).toBeDefined();
    expect(router.push).not.toHaveBeenCalled();
  });
});
