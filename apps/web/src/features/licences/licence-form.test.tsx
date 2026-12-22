import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { licence, LICENCE_ID } from '@/testing/licences';
import { router } from '@/testing/page-harness';
import { LicenceForm } from './licence-form';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);

function fill(values: Readonly<Record<string, string>>): void {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}
const submit = (name: string): boolean => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('LicenceForm', () => {
  it('adds a licence with blank optional fields as null, then opens it', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: licence });
    render(<LicenceForm />);

    fill({ Name: ' Office Suite ', 'Total seats': '10', 'Expiry date': '2027-12-31' });
    submit('Add licence');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/assets/licences/${LICENCE_ID}`));
    expect(calls).toEqual([
      {
        url: '/api/v1/software-licenses',
        method: 'POST',
        body: {
          name: 'Office Suite',
          publisher: null,
          vendor: null,
          type: 'subscription',
          totalSeats: 10,
          startDate: null,
          expiryDate: '2027-12-31',
          cost: null,
          invoiceNumber: null,
          keyReference: null,
          notes: null,
        },
      },
    ]);
  });

  it('drops the expiry date for a perpetual licence', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: licence });
    render(<LicenceForm licence={licence} />);

    fill({ Type: 'perpetual' });
    expect(screen.queryByLabelText('Expiry date')).toBeNull();
    submit('Save licence');

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(calls[0]).toMatchObject({
      url: `/api/v1/software-licenses/${LICENCE_ID}`,
      method: 'PATCH',
      body: {
        type: 'perpetual',
        expiryDate: null,
        cost: '12000.00',
        expectedUpdatedAt: licence.updatedAt,
      },
    });
  });

  it('checks the fields before sending', () => {
    const { calls } = mockFetchSequence({ status: 201, body: licence });
    render(<LicenceForm />);

    submit('Add licence');
    expect(screen.getByText('Enter the licence name.')).toBeTruthy();
    expect(screen.getByText('Enter a whole number from 1 to 100,000.')).toBeTruthy();
    expect(screen.getByText('Enter the date the subscription ends.')).toBeTruthy();

    for (const seats of ['0', '100001', '1.5']) {
      fill({ 'Total seats': seats });
      submit('Add licence');
      expect(screen.getByText('Enter a whole number from 1 to 100,000.')).toBeTruthy();
    }
    fill({ 'Start date': '2027-02-01', 'Expiry date': '2027-01-31', Cost: '12.345' });
    submit('Add licence');
    expect(screen.getByText('The licence cannot expire before it starts.')).toBeTruthy();
    expect(screen.getByText(/at most 2 decimals/)).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('warns against entering the key itself', () => {
    render(<LicenceForm />);
    expect(screen.getByText("Say where the key is kept. Don't enter the key itself.")).toBeTruthy();
  });

  it.each([
    ['STALE_UPDATE', /someone else changed this record/i],
    ['SEATS_IN_USE', /release seats first/i],
  ])('shows %s', async (code, message) => {
    mockFetchSequence({ status: 409, body: apiError(code) });
    render(<LicenceForm licence={licence} />);

    submit('Save licence');

    expect(await screen.findByText(message)).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
