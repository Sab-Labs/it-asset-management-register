import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AmcContract } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { AmcContractForm } from './amc-contract-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/a-1',
}));

const contract: AmcContract = {
  id: 'c-1',
  assetId: 'a-1',
  vendor: 'Synthetic AMC Co',
  contractReference: 'AMC-1',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  cost: '300.00',
  notes: 'Quarterly visits',
  createdBy: 'manager@example.test',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  expiry: { state: 'expiring', daysLeft: 17, reminderDay: 30 },
};

function fill(values: Readonly<Record<string, string>>): void {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

const VALID = {
  Vendor: ' Synthetic AMC Co ',
  'Contract reference': 'AMC-2',
  'Start date': '2027-01-01',
  'End date': '2027-12-31',
};

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('AmcContractForm (WAR-F02)', () => {
  it('creates a contract with optional fields as null, then refreshes', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: contract });
    render(<AmcContractForm assetId="a-1" />);

    fill(VALID);
    fireEvent.click(screen.getByRole('button', { name: 'Add contract' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assets/a-1/amc-contracts',
      method: 'POST',
      body: {
        vendor: 'Synthetic AMC Co',
        contractReference: 'AMC-2',
        startDate: '2027-01-01',
        endDate: '2027-12-31',
        cost: null,
        notes: null,
      },
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect((screen.getByLabelText('Contract reference') as HTMLInputElement).value).toBe('');
  });

  it('edits a contract by sending every field with the copy it changed', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: contract });
    render(<AmcContractForm assetId="a-1" contract={contract} />);

    expect(screen.getByRole('form', { name: 'Edit contract AMC-1' })).toBeTruthy();
    fill({ Cost: '350.50' });
    fireEvent.click(screen.getByRole('button', { name: 'Save contract' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assets/a-1/amc-contracts/c-1',
      method: 'PATCH',
      body: {
        vendor: 'Synthetic AMC Co',
        contractReference: 'AMC-1',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        cost: '350.50',
        notes: 'Quarterly visits',
        expectedUpdatedAt: '2026-12-01T10:00:00.000Z',
      },
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('checks required fields, the date order and the cost before sending', () => {
    const { calls } = mockFetchSequence({ status: 201, body: contract });
    render(<AmcContractForm assetId="a-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Add contract' }));
    expect(screen.getByText('Enter the vendor.')).toBeTruthy();
    expect(screen.getByText('Enter the reference.')).toBeTruthy();
    expect(screen.getByText('Enter the start date.')).toBeTruthy();
    expect(screen.getByText('Enter the end date.')).toBeTruthy();

    fill({ ...VALID, 'End date': '2026-12-31', Cost: '12.345' });
    fireEvent.click(screen.getByRole('button', { name: 'Add contract' }));
    expect(screen.getByText('The contract cannot end before it starts.')).toBeTruthy();
    expect(screen.getByText(/at most 2 decimals/)).toBeTruthy();
    expect(calls).toHaveLength(0);
  });
});

describe('AmcContractForm errors (WAR-F02)', () => {
  it.each([
    ['AMC_OVERLAP', 409, /overlaps another AMC contract/i],
    ['STALE_UPDATE', 409, /someone else changed this record/i],
    ['INVALID_CONTRACT_DATES', 400, /cannot end before it starts/i],
  ])('shows %s', async (code, status, message) => {
    mockFetchSequence({ status, body: apiError(code) });
    render(<AmcContractForm assetId="a-1" contract={contract} />);

    fireEvent.click(screen.getByRole('button', { name: 'Save contract' }));

    expect(await screen.findByText(message)).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
