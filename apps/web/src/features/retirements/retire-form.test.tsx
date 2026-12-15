import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { RetireForm } from './retire-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/a-1',
}));

const asset = { id: 'a-1', updatedAt: '2026-12-02T00:00:00.000Z' };

function open(): void {
  render(<RetireForm asset={asset} today="2026-12-14" currency="EUR" />);
  fireEvent.click(screen.getByRole('button', { name: 'Retire asset' }));
}

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('RetireForm (RTR-F01)', () => {
  it('retires with only a reason, defaulting the date to today', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: {} });
    open();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' End of life ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm retirement' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assets/a-1/retirement',
      method: 'POST',
      body: {
        reason: 'End of life',
        retirementDate: '2026-12-14',
        expectedUpdatedAt: '2026-12-02T00:00:00.000Z',
      },
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('sends the disposal details and notes when given', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: {} });
    open();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Broken screen' } });
    fireEvent.change(screen.getByLabelText('Retirement date'), {
      target: { value: '2026-12-10' },
    });
    fireEvent.change(screen.getByLabelText('Disposal method'), { target: { value: 'sold' } });
    fireEvent.change(screen.getByLabelText('Disposal date'), { target: { value: '2026-12-12' } });
    fireEvent.change(screen.getByLabelText('Disposal value (EUR)'), {
      target: { value: '40.00' },
    });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: ' Sold to staff ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm retirement' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({
      reason: 'Broken screen',
      retirementDate: '2026-12-10',
      disposalMethod: 'sold',
      disposalDate: '2026-12-12',
      disposalValue: '40.00',
      notes: 'Sold to staff',
      expectedUpdatedAt: '2026-12-02T00:00:00.000Z',
    });
  });

  it('needs a reason and a valid amount before sending anything', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: {} });
    open();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Disposal value (EUR)'), {
      target: { value: '-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm retirement' }));

    expect(await screen.findByText('Enter a reason.')).toBeTruthy();
    expect(screen.getByText('Enter an amount such as 120.00.')).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('ignores an unknown disposal choice', () => {
    open();
    const select = screen.getByLabelText<HTMLSelectElement>('Disposal method');

    fireEvent.change(select, { target: { value: 'burned' } });

    expect(select.value).toBe('');
  });

  it('explains a refused retirement', async () => {
    mockFetchSequence({ status: 409, body: apiError('ASSET_HELD') });
    open();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'End of life' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm retirement' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/Process its return/);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
