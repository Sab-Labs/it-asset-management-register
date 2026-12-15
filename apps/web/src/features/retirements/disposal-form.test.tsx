import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetRetirement } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { DisposalForm } from './disposal-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/a-1',
}));

const retirement: AssetRetirement = {
  assetId: 'a-1',
  reason: 'End of life',
  retirementDate: '2026-12-10',
  disposalMethod: 'recycled',
  disposalDate: null,
  disposalValue: '15.50',
  notes: null,
  retiredBy: 'manager@example.test',
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-11T10:00:00.000Z',
};

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('DisposalForm (RTR-F02)', () => {
  it('starts from the recorded disposal and sends every field with the version', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: retirement });
    render(<DisposalForm retirement={retirement} today="2026-12-14" currency="EUR" />);

    expect(screen.getByLabelText<HTMLSelectElement>('Disposal method').value).toBe('recycled');
    fireEvent.change(screen.getByLabelText('Disposal date'), { target: { value: '2026-12-12' } });
    fireEvent.change(screen.getByLabelText('Disposal value (EUR)'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save disposal' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assets/a-1/retirement',
      method: 'PATCH',
      body: {
        disposalMethod: 'recycled',
        disposalDate: '2026-12-12',
        disposalValue: null,
        expectedUpdatedAt: '2026-12-11T10:00:00.000Z',
      },
    });
    expect(await screen.findByText('Disposal saved.')).toBeTruthy();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('clears the method when "Not recorded yet" is chosen', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: retirement });
    render(
      <DisposalForm
        retirement={{ ...retirement, disposalValue: null }}
        today="2026-12-14"
        currency="EUR"
      />,
    );

    fireEvent.change(screen.getByLabelText('Disposal method'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save disposal' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toMatchObject({ disposalMethod: null, disposalValue: null });
  });

  it('refuses a bad amount without sending', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: retirement });
    render(<DisposalForm retirement={retirement} today="2026-12-14" currency="EUR" />);

    fireEvent.change(screen.getByLabelText('Disposal value (EUR)'), {
      target: { value: '12.345' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save disposal' }));

    expect(await screen.findByText('Enter an amount such as 120.00.')).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('explains a refused change', async () => {
    mockFetchSequence({ status: 400, body: apiError('INVALID_DISPOSAL_DATE') });
    render(<DisposalForm retirement={retirement} today="2026-12-14" currency="EUR" />);

    fireEvent.click(screen.getByRole('button', { name: 'Save disposal' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/between the retirement date/);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
