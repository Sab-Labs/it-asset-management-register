import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Dashboard } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, renderPage, reply, userWith } from '@/testing/page-harness';
import DashboardPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const MONTHS = [
  '2026-01',
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
  '2026-12',
];

function dashboard(overrides: Partial<Dashboard> = {}): Dashboard {
  return {
    scope: 'organization',
    asOf: '2026-12-15',
    currency: 'USD',
    summary: {
      total: 8,
      available: 2,
      assigned: 1,
      maintenance: 1,
      retired: 1,
      lostOrDamaged: 2,
      warrantyExpiring: 4,
      warrantyExpired: 1,
    },
    statusOverview: [
      { status: 'available', count: 2 },
      { status: 'reserved', count: 1 },
      { status: 'assigned', count: 1 },
      { status: 'pending_inspection', count: 1 },
      { status: 'maintenance', count: 1 },
      { status: 'retired', count: 1 },
      { status: 'lost', count: 1 },
    ],
    byCategory: [{ id: 'c1', name: 'Laptops', count: 4 }],
    byDepartment: [
      { id: 'd1', name: 'Finance', count: 3 },
      { id: null, name: null, count: 1 },
    ],
    byLocation: [{ id: 'l1', name: 'Head office', count: 3 }],
    warranty: {
      expired: 1,
      days0To30: 2,
      days31To60: 1,
      days61To90: 1,
      over90: 1,
      notRecorded: 1,
    },
    procurement: {
      months: MONTHS.map((month) => ({
        month,
        count: month === '2026-12' ? 3 : 0,
        totalCost: month === '2026-12' ? '105.30' : '0.00',
      })),
      withoutPurchaseDate: 2,
      costIncluded: true,
    },
    maintenance: null,
    ...overrides,
  };
}

const MANAGER = userWith(['assets.read']);

describe('dashboard page', () => {
  it('shows organization-wide tiles, charts and procurement cost (DSH-F01)', async () => {
    const { paths } = mockApi({ '/auth/me': MANAGER, '/dashboard': dashboard() });

    await renderPage(DashboardPage());

    expect(paths).toContain('/dashboard');
    expect(screen.getByRole('heading', { name: 'Welcome, Test Person' })).toBeTruthy();
    expect(screen.getByText('Organization-wide asset overview as of 15 Dec 2026.')).toBeTruthy();
    // The four lead figures come first, in their own group; the rest follow in a quieter row.
    const [primary, secondary] = document.querySelectorAll('dl');
    const termsOf = (list: HTMLElement | undefined) =>
      list === undefined
        ? []
        : within(list)
            .getAllByRole('term')
            .map((term) => term.textContent);
    expect(termsOf(primary)).toEqual([
      'Total assets',
      'Assigned',
      'In maintenance',
      'Warranty expiring',
    ]);
    expect(termsOf(secondary)).toEqual([
      'Available',
      'Retired',
      'Lost or damaged',
      'Warranty expired',
    ]);
    // Colour is never the only signal: each highlighted figure says why in words.
    expect(screen.getByText('Renew or replace soon')).toBeTruthy();
    expect(screen.getByText('Needs follow-up')).toBeTruthy();
    expect(screen.getByText('Out of warranty')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Breakdowns' })).toBeTruthy();
    for (const name of [
      'Assets by status',
      'Warranty time left',
      'Assets by category',
      'Assets by department',
      'Assets by location',
      'Assets bought per month',
    ]) {
      expect(screen.getByRole('figure', { name })).toBeTruthy();
    }
    const departments = screen.getByRole('figure', { name: 'Assets by department' });
    expect(within(departments).getAllByText('Not set').length).toBeGreaterThan(0);
    const cost = screen.getByRole('table', { name: 'Purchase cost per month' });
    expect(within(cost).getByText('US$105.30')).toBeTruthy();
    expect(within(cost).getByText('Dec 2026')).toBeTruthy();
    expect(screen.getByText('2 asset(s) have no purchase date and are not shown.')).toBeTruthy();
  });

  it('names a narrower scope and leaves the cost out (DSH-F02)', async () => {
    const narrow = dashboard({
      scope: 'department',
      procurement: {
        months: MONTHS.map((month) => ({ month, count: 0, totalCost: null })),
        withoutPurchaseDate: 0,
        costIncluded: false,
      },
    });
    mockApi({ '/auth/me': userWith(['assets.read.department']), '/dashboard': narrow });

    await renderPage(DashboardPage());

    expect(
      screen.getByText('Asset overview for your department and its team as of 15 Dec 2026.'),
    ).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Purchase cost per month' })).toBeNull();
    expect(screen.queryByText(/have no purchase date/)).toBeNull();
  });

  it('shows the maintenance panel, with "assigned to me" when present (DSH-F03)', async () => {
    mockApi({
      '/auth/me': MANAGER,
      '/dashboard': dashboard({
        maintenance: { open: 1, assigned: 2, inProgress: 3, pendingParts: 4, assignedToMe: 5 },
      }),
    });

    await renderPage(DashboardPage());

    const panel = screen.getByRole('heading', { name: 'Open maintenance requests' });
    const card = panel.closest('section');
    expect(card).not.toBeNull();
    const terms = within(card ?? document.body)
      .getAllByRole('term')
      .map((term) => term.textContent);
    expect(terms).toEqual(['Open', 'Assigned', 'In progress', 'Pending parts', 'Assigned to me']);
  });

  it('leaves out "assigned to me" for readers who do not work on tickets (DSH-F03)', async () => {
    mockApi({
      '/auth/me': MANAGER,
      '/dashboard': dashboard({
        maintenance: { open: 0, assigned: 0, inProgress: 0, pendingParts: 0, assignedToMe: null },
      }),
    });

    await renderPage(DashboardPage());

    expect(screen.getByRole('heading', { name: 'Open maintenance requests' })).toBeTruthy();
    expect(screen.queryByText('Assigned to me')).toBeNull();
  });

  it('highlights no figure when nothing needs attention', async () => {
    mockApi({
      '/auth/me': MANAGER,
      '/dashboard': dashboard({
        summary: {
          total: 3,
          available: 3,
          assigned: 0,
          maintenance: 0,
          retired: 0,
          lostOrDamaged: 0,
          warrantyExpiring: 0,
          warrantyExpired: 0,
        },
      }),
    });

    await renderPage(DashboardPage());

    for (const text of ['Renew or replace soon', 'Needs follow-up', 'Out of warranty']) {
      expect(screen.queryByText(text)).toBeNull();
    }
  });

  it('keeps open repair work in view when no assets are (DSH-F03, DSH-F05)', async () => {
    mockApi({
      '/auth/me': userWith(['maintenance.work']),
      '/dashboard': dashboard({
        summary: {
          total: 0,
          available: 0,
          assigned: 0,
          maintenance: 0,
          retired: 0,
          lostOrDamaged: 0,
          warrantyExpiring: 0,
          warrantyExpired: 0,
        },
        maintenance: { open: 2, assigned: 1, inProgress: 0, pendingParts: 0, assignedToMe: 1 },
      }),
    });

    await renderPage(DashboardPage());

    expect(screen.getByText('No assets to show')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Open maintenance requests' })).toBeTruthy();
    expect(screen.getByText('Assigned to me')).toBeTruthy();
  });

  it('hides the maintenance panel when there is none (DSH-F03)', async () => {
    mockApi({ '/auth/me': MANAGER, '/dashboard': dashboard() });

    await renderPage(DashboardPage());

    expect(screen.queryByRole('heading', { name: 'Open maintenance requests' })).toBeNull();
  });

  it('keeps the welcome and reports a dashboard that fails to load (DSH-F04)', async () => {
    mockApi({ '/auth/me': MANAGER, '/dashboard': reply(503, apiError('SERVICE_UNAVAILABLE')) });

    await renderPage(DashboardPage());

    expect(screen.getByRole('heading', { name: 'Welcome, Test Person' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('The dashboard could not be loaded.');
  });

  it('explains a refused dashboard (DSH-F04)', async () => {
    mockApi({ '/auth/me': userWith([]), '/dashboard': reply(403, apiError('FORBIDDEN')) });

    await renderPage(DashboardPage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('explains an empty view instead of drawing empty charts (DSH-F05)', async () => {
    mockApi({
      '/auth/me': userWith(['assets.read.own'], null),
      '/dashboard': dashboard({
        scope: 'own',
        summary: {
          total: 0,
          available: 0,
          assigned: 0,
          maintenance: 0,
          retired: 0,
          lostOrDamaged: 0,
          warrantyExpiring: 0,
          warrantyExpired: 0,
        },
      }),
    });

    await renderPage(DashboardPage());

    expect(screen.getByRole('heading', { name: 'Welcome, Person' })).toBeTruthy();
    expect(screen.getByText('No assets to show')).toBeTruthy();
    expect(screen.queryByRole('figure')).toBeNull();
  });

  it('sends a lost session to sign-in', async () => {
    mockApi({ '/auth/me': reply(401, apiError('UNAUTHENTICATED')) });

    expect(await pageExit(DashboardPage())).toBe('/login');
  });
});
