import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Asset, AssetCategory } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply, userWith } from '@/testing/page-harness';
import AssetsPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000a501';
const CATEGORY_ID = '00000000-0000-4000-8000-00000000c501';

const asset: Asset = {
  id: ID,
  assetTag: 'AST-LAPTOP-000001',
  name: 'Test laptop',
  category: { id: CATEGORY_ID, code: 'LAPTOP', name: 'Laptop' },
  manufacturer: null,
  model: null,
  serialNumber: null,
  description: null,
  purchaseDate: null,
  purchaseCost: null,
  vendor: null,
  invoiceNumber: null,
  warrantyStartDate: null,
  warrantyEndDate: null,
  warrantyProvider: null,
  warrantyReference: null,
  amcDetails: null,
  usefulLifeYears: null,
  residualValue: null,
  location: { id: '00000000-0000-4000-8000-00000000f501', name: 'Head office' },
  department: null,
  condition: 'good',
  status: 'available',
  remarks: null,
  customValues: {},
  currentAssignment: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

const category: AssetCategory = {
  id: CATEGORY_ID,
  code: 'LAPTOP',
  name: 'Laptops',
  description: null,
  customFieldDefinitions: [],
  defaultUsefulLifeYears: null,
  defaultResidualPercent: null,
  isSystem: false,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('assets list page', () => {
  it('lists assets and offers register and export to a manager who can export', async () => {
    mockApi({
      '/auth/me': userWith(['assets.read', 'assets.manage', 'assets.export']),
      '/assets': pageOf([asset]),
      '/asset-categories': pageOf([category]),
    });

    await renderPage(AssetsPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'AST-LAPTOP-000001' }).getAttribute('href')).toBe(
      `/assets/${ID}`,
    );
    expect(screen.getByText('Test laptop')).toBeTruthy();
    expect(screen.getByText('Head office')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Laptops' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Register asset' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Export CSV' })).toBeTruthy();
  });

  it('hides register and export from a reader', async () => {
    mockApi({
      '/auth/me': userWith(['assets.read']),
      '/assets': pageOf([asset]),
      '/asset-categories': pageOf([]),
    });

    await renderPage(AssetsPage({ searchParams: params({}) }));

    expect(screen.queryByRole('link', { name: 'Register asset' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Export CSV' })).toBeNull();
  });

  it('passes the filters to the API and keeps them in the form', async () => {
    const api = mockApi({
      '/auth/me': userWith(['assets.read']),
      '/assets': pageOf([]),
      '/asset-categories': pageOf([category]),
    });

    await renderPage(
      AssetsPage({ searchParams: params({ search: 'laptop', status: 'available', page: '2' }) }),
    );

    expect(api.paths).toContain('/assets?search=laptop&status=available&page=2&pageSize=20');
    expect(screen.getByRole('searchbox', { name: 'Search' }).getAttribute('value')).toBe('laptop');
    expect(screen.getByText('No assets found')).toBeTruthy();
  });

  it('keeps the filters in the page links', async () => {
    mockApi({
      '/auth/me': userWith(['assets.read']),
      '/assets': { ...pageOf([asset]), totalItems: 21, totalPages: 2 },
      '/asset-categories': pageOf([]),
    });

    await renderPage(AssetsPage({ searchParams: params({ status: 'available' }) }));

    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/assets?status=available&page=2',
    );
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), '/assets': reply(403, apiError('FORBIDDEN')) });

    await renderPage(AssetsPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
