import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetDepreciation } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { DepreciationCard } from './depreciation-card';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/a-1',
}));

const configured: AssetDepreciation = {
  assetId: 'a-1',
  usefulLifeYears: 5,
  residualValue: '200.00',
  configured: true,
  missing: [],
  purchaseCost: '1200.00',
  startDate: '2026-01-15',
  endDate: '2031-01-15',
  asOf: '2031-02-01',
  monthsElapsed: 60,
  annualDepreciation: '200.00',
  accumulatedDepreciation: '1000.00',
  bookValue: '200.00',
  fullyDepreciated: true,
  schedule: [
    {
      year: 1,
      startDate: '2026-01-15',
      endDate: '2027-01-15',
      depreciation: '200.00',
      closingBookValue: '1000.00',
    },
    {
      year: 2,
      startDate: '2027-01-15',
      endDate: '2028-01-15',
      depreciation: '200.00',
      closingBookValue: '800.00',
    },
  ],
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const unconfigured: AssetDepreciation = {
  ...configured,
  usefulLifeYears: null,
  residualValue: null,
  configured: false,
  missing: ['purchaseDate', 'usefulLifeYears'],
  purchaseCost: null,
  startDate: null,
  endDate: null,
  asOf: null,
  monthsElapsed: null,
  annualDepreciation: null,
  accumulatedDepreciation: null,
  bookValue: null,
  fullyDepreciated: null,
  schedule: [],
};

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DepreciationCard (DPR-F01, DPR-F02)', () => {
  it('shows the figures and the yearly schedule', () => {
    render(<DepreciationCard depreciation={configured} currency="EUR" canManage={false} />);

    expect(screen.getByText('5 years')).toBeTruthy();
    expect(screen.getByText('€1,000.00', { selector: 'dd' })).toBeTruthy();
    expect(screen.getByText('Fully depreciated')).toBeTruthy();
    expect(screen.getByText('€800.00')).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByRole('form', { name: 'Depreciation settings' })).toBeNull();
  });

  it('says what is missing when nothing can be calculated', () => {
    render(<DepreciationCard depreciation={unconfigured} currency="EUR" canManage={false} />);

    expect(
      screen.getByText('Figures appear once the purchase date, useful life are recorded.'),
    ).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('uses "is" for a single missing setting', () => {
    render(
      <DepreciationCard
        depreciation={{ ...unconfigured, missing: ['purchaseCost'] }}
        currency="EUR"
        canManage={false}
      />,
    );

    expect(screen.getByText('Figures appear once the purchase cost is recorded.')).toBeTruthy();
  });
});

describe('DepreciationForm (DPR-F03)', () => {
  it('sends life, residual and the version, then refreshes', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: configured });
    render(<DepreciationCard depreciation={configured} currency="EUR" canManage />);

    fireEvent.change(screen.getByLabelText('Useful life (years)'), { target: { value: ' 4 ' } });
    fireEvent.change(screen.getByLabelText('Residual value (EUR)'), {
      target: { value: '150' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save depreciation' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assets/a-1/depreciation',
      method: 'PATCH',
      body: {
        usefulLifeYears: 4,
        residualValue: '150',
        expectedUpdatedAt: '2026-12-01T10:00:00.000Z',
      },
    });
    expect(await screen.findByText('Depreciation settings saved.')).toBeTruthy();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('clears both settings when left empty', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: unconfigured });
    render(<DepreciationCard depreciation={configured} currency="EUR" canManage />);

    fireEvent.change(screen.getByLabelText('Useful life (years)'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Residual value (EUR)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save depreciation' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toMatchObject({ usefulLifeYears: null, residualValue: null });
  });

  it.each([
    ['0', '200.00', 'Enter whole years from 1 to 50.'],
    ['51', '200.00', 'Enter whole years from 1 to 50.'],
    ['2.5', '200.00', 'Enter whole years from 1 to 50.'],
    ['5', '12.345', 'Enter an amount such as 200.00.'],
    ['5', '-1', 'Enter an amount such as 200.00.'],
  ])('refuses life %s and residual %s without sending', async (life, residual, message) => {
    const { calls } = mockFetchSequence({ status: 200, body: configured });
    render(<DepreciationCard depreciation={unconfigured} currency="EUR" canManage />);

    fireEvent.change(screen.getByLabelText('Useful life (years)'), { target: { value: life } });
    fireEvent.change(screen.getByLabelText('Residual value (EUR)'), {
      target: { value: residual },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save depreciation' }));

    expect(await screen.findByText(message)).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('shows the API refusal', async () => {
    mockFetchSequence({ status: 400, body: apiError('INVALID_RESIDUAL_VALUE') });
    render(<DepreciationCard depreciation={configured} currency="EUR" canManage />);

    fireEvent.click(screen.getByRole('button', { name: 'Save depreciation' }));

    expect(
      await screen.findByText(
        'The residual value needs a purchase cost and may not be more than it.',
      ),
    ).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
