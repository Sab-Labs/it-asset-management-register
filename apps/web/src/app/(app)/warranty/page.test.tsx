import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AmcItem, WarrantyItem } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import WarrantyPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ASSET = {
  id: '00000000-0000-4000-8000-00000000a501',
  assetTag: 'AST-LAPTOP-000001',
  name: 'Test laptop',
};

const warrantyItem: WarrantyItem = {
  asset: ASSET,
  warrantyProvider: 'Synthetic Warranty Ltd',
  warrantyReference: 'W-1',
  warrantyEndDate: '2027-01-03',
  expiry: { state: 'expiring', daysLeft: 20, reminderDay: 30 },
};

const amcItem: AmcItem = {
  id: '00000000-0000-4000-8000-00000000c801',
  asset: ASSET,
  vendor: 'Synthetic AMC Co',
  contractReference: 'AMC-1',
  startDate: '2026-01-01',
  endDate: '2026-12-01',
  expiry: { state: 'expired', daysLeft: -13, reminderDay: null },
};

describe('warranty page (WAR-F05)', () => {
  it('opens on expiring warranties with the reminder reached', async () => {
    const api = mockApi({ '/warranties/expiring': pageOf([warrantyItem]) });

    await renderPage(WarrantyPage({ searchParams: params({}) }));

    expect(api.paths).toContain('/warranties/expiring?state=expiring&page=1&pageSize=20');
    expect(screen.getByRole('table', { name: 'Warranties expiring' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'AST-LAPTOP-000001' }).getAttribute('href')).toBe(
      `/assets/${ASSET.id}`,
    );
    expect(screen.getByText('Expires in 20 days')).toBeTruthy();
    expect(screen.getByText('30-day reminder')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'AMC renewals due' }).getAttribute('href')).toBe(
      '/warranty?view=amc-due',
    );
  });

  it('shows expired warranties for that view', async () => {
    const api = mockApi({ '/warranties/expiring': pageOf([]) });

    await renderPage(WarrantyPage({ searchParams: params({ view: 'expired' }) }));

    expect(api.paths).toContain('/warranties/expiring?state=expired&page=1&pageSize=20');
    expect(screen.getByText('Nothing to show')).toBeTruthy();
  });

  it.each([
    ['amc-due', 'due', 'AMC renewals due'],
    ['amc-expired', 'expired', 'AMC expired'],
  ])('lists AMC contracts for %s', async (view, state, caption) => {
    const api = mockApi({ '/amc/expiring': pageOf([amcItem]) });

    await renderPage(WarrantyPage({ searchParams: params({ view }) }));

    expect(api.paths).toContain(`/amc/expiring?state=${state}&page=1&pageSize=20`);
    expect(screen.getByRole('table', { name: caption })).toBeTruthy();
    expect(screen.getByText('AMC-1')).toBeTruthy();
    expect(screen.getByText('Expired 13 days ago')).toBeTruthy();
  });

  it('falls back to the first view for an unknown one', async () => {
    const api = mockApi({ '/warranties/expiring': pageOf([]) });

    await renderPage(WarrantyPage({ searchParams: params({ view: 'nonsense' }) }));

    expect(api.paths).toContain('/warranties/expiring?state=expiring&page=1&pageSize=20');
  });

  it('keeps the view in the page links', async () => {
    mockApi({ '/amc/expiring': { ...pageOf([amcItem]), totalItems: 21, totalPages: 2 } });

    await renderPage(WarrantyPage({ searchParams: params({ view: 'amc-due' }) }));

    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/warranty?view=amc-due&page=2',
    );
  });

  it.each(['expiring', 'amc-due'])('says access is denied on a 403 (%s)', async (view) => {
    mockApi({
      '/warranties/expiring': reply(403, apiError('FORBIDDEN')),
      '/amc/expiring': reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(WarrantyPage({ searchParams: params({ view }) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
