import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MaintenanceRequest } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import MaintenancePage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ticket: MaintenanceRequest = {
  id: '00000000-0000-4000-8000-00000000d901',
  asset: {
    id: '00000000-0000-4000-8000-00000000a501',
    assetTag: 'AST-LAPTOP-000001',
    name: 'Test laptop',
    status: 'assigned',
  },
  issueDescription: 'Screen flickers',
  priority: 'high',
  status: 'assigned',
  assignedTo: { id: '00000000-0000-4000-8000-0000000000b1', email: 'tech@example.test' },
  serviceProvider: null,
  repairCost: null,
  startDate: null,
  completionDate: null,
  priorAssetStatus: null,
  resolutionNotes: null,
  cancelReason: null,
  raisedBy: { id: '00000000-0000-4000-8000-0000000000c1', email: 'holder@example.test' },
  createdAt: '2026-12-14T09:00:00.000Z',
  updatedAt: '2026-12-14T09:00:00.000Z',
};

describe('maintenance queue page (MNR-F04)', () => {
  it('lists requests with their status, priority and technician', async () => {
    const api = mockApi({ '/maintenance-requests': pageOf([ticket]) });

    await renderPage(MaintenancePage({ searchParams: params({}) }));

    expect(api.paths).toContain('/maintenance-requests?page=1&pageSize=20');
    expect(screen.getByRole('table', { name: 'Maintenance requests' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'AST-LAPTOP-000001 · Test laptop' }).getAttribute('href'),
    ).toBe(`/maintenance/${ticket.id}`);
    const table = within(screen.getByRole('table', { name: 'Maintenance requests' }));
    expect(table.getByText('High')).toBeTruthy();
    expect(table.getByText('tech@example.test')).toBeTruthy();
  });

  it('passes the filters to the API and shows an empty result', async () => {
    const api = mockApi({ '/maintenance-requests': pageOf([]) });

    await renderPage(
      MaintenancePage({
        searchParams: params({ status: 'open', priority: 'critical', assignedToMe: 'true' }),
      }),
    );

    expect(api.paths).toContain(
      '/maintenance-requests?status=open&priority=critical&assignedToMe=true&page=1&pageSize=20',
    );
    expect(screen.getByText('No maintenance requests found')).toBeTruthy();
  });

  it('shows an unassigned ticket with a dash for the technician', async () => {
    mockApi({ '/maintenance-requests': pageOf([{ ...ticket, assignedTo: null }]) });
    await renderPage(MaintenancePage({ searchParams: params({}) }));
    expect(screen.getByText('—')).toBeTruthy();
  });

  it('says access is denied when the API refuses', async () => {
    mockApi({ '/maintenance-requests': reply(403, apiError('FORBIDDEN')) });

    await renderPage(MaintenancePage({ searchParams: params({}) }));

    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
