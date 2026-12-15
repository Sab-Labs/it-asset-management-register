import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportPage, ReportSummary } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import ReportViewPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const SUMMARY: ReportSummary = {
  id: 'asset-register',
  title: 'Complete asset register',
  dateFilter: 'Purchase date',
  columns: [
    { key: 'assetTag', label: 'Asset tag', type: 'text' },
    { key: 'purchaseDate', label: 'Purchase date', type: 'date' },
    { key: 'purchaseCost', label: 'Purchase cost', type: 'money' },
    { key: 'holder', label: 'Holder', type: 'text' },
  ],
};

const PAGE: ReportPage = {
  ...SUMMARY,
  rows: [{ assetTag: 'AST-1', purchaseDate: '2026-01-15', purchaseCost: '1250.50', holder: null }],
  page: 1,
  pageSize: 50,
  totalItems: 1,
  totalPages: 1,
};

const CATEGORY = { id: '00000000-0000-4000-8000-0000000000c1', name: 'Laptops' };
const DEPARTMENT = { id: '00000000-0000-4000-8000-0000000000d1', name: 'IT' };

function routes(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    '/reports': [SUMMARY],
    '/reports/asset-register': PAGE,
    '/settings': { currency: 'USD' },
    '/asset-categories': pageOf([CATEGORY]),
    '/departments': pageOf([DEPARTMENT]),
    '/locations': pageOf([]),
    ...overrides,
  };
}

const view = (search: Record<string, string> = {}, reportId = 'asset-register') =>
  ReportViewPage({ params: params({ reportId }), searchParams: params(search) });

describe('report view page (RPT-F02 to RPT-F05)', () => {
  it('shows the filtered rows, formatted, with download links carrying the filters', async () => {
    const api = mockApi(routes());

    await renderPage(view({ status: 'available', dateFrom: '2026-01-01' }));

    expect(api.paths).toContain(
      '/reports/asset-register?dateFrom=2026-01-01&status=available&page=1&pageSize=50',
    );
    const table = screen.getByRole('table', { name: 'Complete asset register' });
    expect(within(table).getByText('AST-1')).toBeTruthy();
    expect(within(table).getByText('15 Jan 2026')).toBeTruthy();
    expect(within(table).getByText('US$1,250.50')).toBeTruthy();
    expect(within(table).getByText('—')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Download CSV' }).getAttribute('href')).toBe(
      '/api/v1/reports/asset-register/export?dateFrom=2026-01-01&status=available&format=csv',
    );
    expect(screen.getByRole('link', { name: 'Download Excel' }).getAttribute('href')).toBe(
      '/api/v1/reports/asset-register/export?dateFrom=2026-01-01&status=available&format=xlsx',
    );
    expect(screen.getByRole('button', { name: 'Print' })).toBeTruthy();
    expect(screen.getByText('The date filter applies to: Purchase date.')).toBeTruthy();
  });

  it('offers only the filters the user has choices for', async () => {
    mockApi(routes());

    await renderPage(view());

    expect(screen.getByLabelText('Category')).toBeTruthy();
    expect(screen.getByLabelText('Department')).toBeTruthy();
    // No locations to choose from.
    expect(screen.queryByLabelText('Location')).toBeNull();
    expect(screen.getByLabelText('From')).toBeTruthy();
    expect(screen.getByLabelText('Asset status')).toBeTruthy();
  });

  it('hides filters a technician may not list (RPT-F05)', async () => {
    mockApi(
      routes({
        '/departments': reply(403, apiError('FORBIDDEN')),
        '/locations': reply(403, apiError('FORBIDDEN')),
        '/asset-categories': reply(403, apiError('FORBIDDEN')),
      }),
    );

    await renderPage(view());

    expect(screen.queryByLabelText('Department')).toBeNull();
    expect(screen.queryByLabelText('Category')).toBeNull();
    expect(screen.getByRole('table', { name: 'Complete asset register' })).toBeTruthy();
  });

  it('pages, keeping the filters', async () => {
    mockApi(
      routes({
        '/reports/asset-register': { ...PAGE, page: 2, totalItems: 120, totalPages: 3 },
      }),
    );

    await renderPage(view({ status: 'lost', page: '2' }));

    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/reports/asset-register?status=lost&page=3',
    );
  });

  it('explains instead of asking the API when the dates are reversed', async () => {
    const api = mockApi(routes());

    await renderPage(view({ dateFrom: '2026-02-01', dateTo: '2026-01-01' }));

    expect(screen.getByText('Check the dates')).toBeTruthy();
    expect(api.paths.some((path) => path.startsWith('/reports/asset-register'))).toBe(false);
    expect(screen.queryByRole('link', { name: 'Download CSV' })).toBeNull();
  });

  it('shows an empty state and no download when nothing matches', async () => {
    mockApi(routes({ '/reports/asset-register': { ...PAGE, rows: [], totalItems: 0 } }));

    await renderPage(view());

    expect(screen.getByText('No rows')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Download CSV' })).toBeNull();
  });

  it('asks for narrower filters instead of offering a download over 5,000 rows', async () => {
    mockApi(routes({ '/reports/asset-register': { ...PAGE, totalItems: 5001, totalPages: 101 } }));

    await renderPage(view());

    expect(screen.getByText('Narrow the filters to 5,000 rows or fewer to download.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Download Excel' })).toBeNull();
  });

  it('is not found for a report the user may not run', async () => {
    mockApi(routes());

    expect(await pageExit(view({}, 'depreciation'))).toBe('notFound');
  });

  it('says so when the user may run no report, or this one is refused', async () => {
    mockApi(routes({ '/reports': reply(403, apiError('FORBIDDEN')) }));
    await renderPage(view());
    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
    cleanup();

    mockApi(routes({ '/reports/asset-register': reply(403, apiError('FORBIDDEN')) }));
    await renderPage(view());
    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('falls back to US dollars when the settings cannot be read', async () => {
    mockApi(routes({ '/settings': reply(403, apiError('FORBIDDEN')) }));

    await renderPage(view());

    expect(screen.getByText('US$1,250.50')).toBeTruthy();
  });
});
