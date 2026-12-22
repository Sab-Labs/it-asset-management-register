import { cleanup, screen, within } from '@testing-library/react';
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
  photoDocumentId: null,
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

const DEPARTMENT = { id: '00000000-0000-4000-8000-00000000d501', name: 'Finance' };
const LOCATION = { id: '00000000-0000-4000-8000-00000000f501', name: 'Head office' };

/** The lists the filters offer: categories, departments and locations. */
const CHOICES = {
  '/asset-categories': pageOf([category]),
  '/departments': pageOf([DEPARTMENT]),
  '/locations': pageOf([LOCATION]),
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

  it('shows each asset by its photo, or by its category icon (DOC-7)', async () => {
    const photographed = { ...asset, id: 'a-2', name: 'With photo', photoDocumentId: 'd-1' };
    mockApi({
      '/auth/me': userWith(['assets.read']),
      '/assets': pageOf([asset, photographed]),
      ...CHOICES,
    });

    await renderPage(AssetsPage({ searchParams: params({}) }));

    const pictures = screen.getAllByRole('img');
    expect(pictures).toHaveLength(1);
    expect(pictures[0]?.getAttribute('src')).toContain('/api/v1/assets/a-2/documents/d-1/view');
    expect(pictures[0]?.getAttribute('alt')).toBe('Photo of With photo');
  });

  it('puts the register action in the header and export in the filter toolbar', async () => {
    mockApi({
      '/auth/me': userWith(['assets.read', 'assets.manage', 'assets.export']),
      '/assets': pageOf([asset]),
      ...CHOICES,
    });

    await renderPage(AssetsPage({ searchParams: params({}) }));

    const toolbar = within(screen.getByRole('search', { name: 'Filter assets' }));
    expect(toolbar.getByRole('link', { name: 'Export CSV' })).toBeTruthy();
    expect(toolbar.queryByRole('link', { name: 'Register asset' })).toBeNull();
    const header = within(screen.getByRole('banner'));
    expect(header.getByRole('link', { name: 'Register asset' })).toBeTruthy();
    // No filter is set, so there is nothing to clear.
    expect(screen.queryByRole('link', { name: 'Clear filters' })).toBeNull();
  });

  it('filters by department and location, and keeps them in export and page links', async () => {
    const api = mockApi({
      '/auth/me': userWith(['assets.read', 'assets.export']),
      '/assets': { ...pageOf([asset]), totalItems: 21, totalPages: 2 },
      ...CHOICES,
    });

    await renderPage(
      AssetsPage({
        searchParams: params({ departmentId: DEPARTMENT.id, locationId: LOCATION.id }),
      }),
    );

    expect(api.paths).toContain(
      `/assets?departmentId=${DEPARTMENT.id}&locationId=${LOCATION.id}&page=1&pageSize=20`,
    );
    const department = screen.getByRole('combobox', { name: 'Department' });
    expect(within(department).getByRole('option', { name: 'Finance' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Location' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Export CSV' }).getAttribute('href')).toBe(
      `/api/v1/assets/export?departmentId=${DEPARTMENT.id}&locationId=${LOCATION.id}`,
    );
    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      `/assets?departmentId=${DEPARTMENT.id}&locationId=${LOCATION.id}&page=2`,
    );
    expect(screen.getByRole('link', { name: 'Clear filters' }).getAttribute('href')).toBe(
      '/assets',
    );
  });

  it('links to the software licences section only for people who can read it (LIC-1)', async () => {
    const show = async (permissions: readonly string[]): Promise<void> => {
      cleanup();
      mockApi({ '/auth/me': userWith(permissions), '/assets': pageOf([asset]), ...CHOICES });
      await renderPage(AssetsPage({ searchParams: params({}) }));
    };

    await show(['assets.read', 'licenses.read']);
    expect(screen.getByRole('link', { name: 'IT assets' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('link', { name: 'Software licences' }).getAttribute('href')).toBe(
      '/assets/licences',
    );

    await show(['assets.read.department']);
    expect(screen.queryByRole('navigation', { name: 'Asset register sections' })).toBeNull();
    expect(screen.getByText('Test laptop')).toBeTruthy();
  });

  it('leaves out filters the user has nothing to choose from', async () => {
    mockApi({
      '/auth/me': userWith(['assets.read.department']),
      '/assets': pageOf([asset]),
      '/asset-categories': pageOf([]),
      '/departments': reply(403, apiError('FORBIDDEN')),
      '/locations': pageOf([]),
    });

    await renderPage(AssetsPage({ searchParams: params({}) }));

    expect(screen.queryByRole('combobox', { name: 'Department' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Location' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Category' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Status' })).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeTruthy();
  });

  it('gives the tag and name the weight, and links the tag to the record', async () => {
    mockApi({ '/auth/me': userWith(['assets.read']), '/assets': pageOf([asset]), ...CHOICES });

    await renderPage(AssetsPage({ searchParams: params({}) }));

    const table = screen.getByRole('table', { name: 'Assets' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Asset tag', 'Photo', 'Name', 'Status', 'Category', 'Department', 'Location']);
    expect(within(table).getByRole('link', { name: 'AST-LAPTOP-000001' })).toBeTruthy();
    expect(within(table).getByText('Available')).toBeTruthy();
  });

  it('offers to clear the filters when nothing matches them', async () => {
    mockApi({ '/auth/me': userWith(['assets.read']), '/assets': pageOf([]), ...CHOICES });

    await renderPage(AssetsPage({ searchParams: params({ status: 'lost' }) }));

    expect(screen.getByText('Nothing matches these filters.')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Clear filters' }).length).toBe(2);
  });

  it('says when no assets are registered at all, with nothing to clear', async () => {
    mockApi({ '/auth/me': userWith(['assets.read']), '/assets': pageOf([]), ...CHOICES });

    await renderPage(AssetsPage({ searchParams: params({}) }));

    expect(screen.getByText('No assets are registered in your view.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Clear filters' })).toBeNull();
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
