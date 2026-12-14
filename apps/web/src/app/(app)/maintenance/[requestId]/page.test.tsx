import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MaintenanceRequest } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, params, renderPage, reply, userWith } from '@/testing/page-harness';
import MaintenanceRequestPage from './page';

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

const SELF_ID = '00000000-0000-4000-8000-0000000000a1';
const path = `/maintenance-requests/${ticket.id}`;
const SETTINGS = { currency: 'USD', timeZone: 'UTC' };
const HISTORY = [
  {
    fromStatus: null,
    toStatus: 'open',
    note: null,
    actor: 'holder@example.test',
    createdAt: '2026-12-14T09:00:00.000Z',
  },
  {
    fromStatus: 'open',
    toStatus: 'assigned',
    note: 'Over to you',
    actor: 'manager@example.test',
    createdAt: '2026-12-14T09:30:00.000Z',
  },
];

describe('maintenance request page (MNR-F05)', () => {
  const props = { params: params({ requestId: ticket.id }) };

  it('gives a manager reassign, cancel, the documents and the history', async () => {
    mockApi({
      '/auth/me': userWith(['maintenance.read', 'maintenance.manage']),
      [path]: ticket,
      [`${path}/history`]: HISTORY,
      '/settings': SETTINGS,
      [`${path}/documents`]: [],
      '/maintenance-requests/technicians': [
        { id: 'u-1', email: 'one@example.test', fullName: 'Tech One' },
        { id: 'u-2', email: 'two@example.test', fullName: null },
      ],
    });

    await renderPage(MaintenanceRequestPage(props));

    expect(screen.getByRole('heading', { name: 'Maintenance request' })).toBeTruthy();
    expect(screen.getByText('Screen flickers')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to maintenance' }).getAttribute('href')).toBe(
      '/maintenance',
    );
    expect(screen.getByRole('button', { name: 'Reassign' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start work' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeTruthy();
    expect(screen.getByText('Service reports and invoices')).toBeTruthy();
    const history = within(screen.getByRole('table', { name: 'Request history' }));
    expect(history.getByText('Reported')).toBeTruthy();
    expect(history.getByText('Open → Assigned')).toBeTruthy();
    expect(history.getByText('Over to you')).toBeTruthy();
  });

  it('lets the assigned technician work and upload, but not reassign', async () => {
    mockApi({
      '/auth/me': userWith(['maintenance.read', 'maintenance.work']),
      [path]: { ...ticket, assignedTo: { id: SELF_ID, email: 'person@example.test' } },
      [`${path}/history`]: [],
      '/settings': SETTINGS,
      [`${path}/documents`]: [],
    });

    await renderPage(MaintenanceRequestPage(props));

    expect(screen.getByRole('button', { name: 'Start work' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reassign' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel request' })).toBeNull();
    expect(screen.getByText('No history')).toBeTruthy();
  });

  it('gives another technician no actions on a ticket that is not theirs', async () => {
    mockApi({
      '/auth/me': userWith(['maintenance.read', 'maintenance.work']),
      [path]: ticket,
      [`${path}/history`]: [],
      '/settings': SETTINGS,
      [`${path}/documents`]: [],
    });

    await renderPage(MaintenanceRequestPage(props));

    expect(screen.queryByRole('button', { name: 'Start work' })).toBeNull();
  });

  it('lets the requester cancel while open, without documents', async () => {
    const api = mockApi({
      '/auth/me': userWith(['maintenance.request']),
      [path]: {
        ...ticket,
        status: 'open',
        assignedTo: null,
        raisedBy: { id: SELF_ID, email: 'person@example.test' },
      },
      [`${path}/history`]: reply(403, apiError('FORBIDDEN')),
      '/settings': reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(MaintenanceRequestPage(props));

    expect(api.paths).not.toContain(`${path}/documents`);
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to my assets' }).getAttribute('href')).toBe(
      '/my-assets',
    );
    expect(
      screen.getByText('Service reports are shared with IT Support and the asset team.'),
    ).toBeTruthy();
    expect(screen.getByText('Not assigned')).toBeTruthy();
  });

  it('does not let the requester cancel once a technician is assigned', async () => {
    mockApi({
      '/auth/me': userWith(['maintenance.request']),
      [path]: { ...ticket, raisedBy: { id: SELF_ID, email: 'person@example.test' } },
      [`${path}/history`]: [],
      '/settings': SETTINGS,
    });

    await renderPage(MaintenanceRequestPage(props));

    expect(screen.queryByRole('button', { name: 'Cancel request' })).toBeNull();
  });

  it('shows the cancellation reason on a cancelled request', async () => {
    mockApi({
      '/auth/me': userWith(['maintenance.read']),
      [path]: { ...ticket, status: 'cancelled', cancelReason: 'Duplicate report' },
      [`${path}/history`]: [],
      '/settings': SETTINGS,
      [`${path}/documents`]: reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(MaintenanceRequestPage(props));

    expect(screen.getByText('Duplicate report')).toBeTruthy();
  });

  it('shows the not-found page for a ticket outside the caller scope', async () => {
    mockApi({
      '/auth/me': userWith(['maintenance.request']),
      [path]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(MaintenanceRequestPage(props))).toBe('notFound');
  });

  it('says access is denied when the API refuses the record', async () => {
    mockApi({
      '/auth/me': userWith([]),
      [path]: reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(MaintenanceRequestPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
