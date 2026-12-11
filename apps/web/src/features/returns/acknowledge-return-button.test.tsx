import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { AcknowledgeReturnButton } from './acknowledge-return-button';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/returns/rt-1',
}));

afterEach(() => {
  cleanup();
});

describe('AcknowledgeReturnButton (RET-F03)', () => {
  it('acknowledges the return and refreshes', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: { id: 'rt-1' } });
    render(<AcknowledgeReturnButton returnId="rt-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge return' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/returns/rt-1/acknowledge',
      method: 'POST',
      body: undefined,
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('shows the API refusal', async () => {
    mockFetchSequence({ status: 409, body: apiError('ALREADY_ACKNOWLEDGED') });
    render(<AcknowledgeReturnButton returnId="rt-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge return' }));

    expect(await screen.findByText(/already acknowledged/i)).toBeDefined();
  });
});
