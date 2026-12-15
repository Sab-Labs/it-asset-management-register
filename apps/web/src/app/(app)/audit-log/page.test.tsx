import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuditLogEntry } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import AuditLogPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ENTRY: AuditLogEntry = {
  id: '00000000-0000-4000-8000-0000000000a1',
  createdAt: '2026-01-10T10:00:00.000Z',
  actor: { id: '00000000-0000-4000-8000-0000000000u1', email: 'am@example.test' },
  action: 'asset.create',
  entityType: 'asset',
  entityId: 'A-1',
  outcome: 'success',
  ipAddress: '10.0.0.1',
  traceId: 'trace-a',
  metadata: { assetTag: 'AST-1' },
};
const SYSTEM: AuditLogEntry = {
  ...ENTRY,
  id: '00000000-0000-4000-8000-0000000000a2',
  actor: null,
  action: 'notification.expiry_job',
  entityType: 'system',
  entityId: null,
  outcome: 'failure',
};

const view = (search: Record<string, string> = {}) =>
  AuditLogPage({ searchParams: params(search) });

describe('audit log page (AUD-F01 to AUD-F03)', () => {
  it('lists entries newest first with actor, target, outcome and a link to each', async () => {
    const api = mockApi({ '/audit-logs': pageOf([ENTRY, SYSTEM]) });

    await renderPage(view());

    expect(api.paths).toContain('/audit-logs?page=1&pageSize=50');
    const table = screen.getByRole('table', { name: 'Audit log entries' });
    expect(within(table).getByText('am@example.test')).toBeTruthy();
    expect(within(table).getByText('asset A-1')).toBeTruthy();
    expect(within(table).getByText('System')).toBeTruthy();
    expect(within(table).getByText('system')).toBeTruthy();
    expect(within(table).getByText('Success')).toBeTruthy();
    expect(within(table).getByText('Failure')).toBeTruthy();
    const links = within(table).getAllByRole('link');
    expect(links[0]?.getAttribute('href')).toBe(`/audit-log/${ENTRY.id}`);
  });

  it('sends every filter and keeps them when paging', async () => {
    const api = mockApi({
      '/audit-logs': { ...pageOf([ENTRY]), page: 2, totalItems: 120, totalPages: 3 },
    });

    await renderPage(
      view({
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        actor: 'am@',
        action: 'asset.',
        entityType: 'asset',
        entityId: 'A-1',
        outcome: 'success',
        page: '2',
      }),
    );

    expect(api.paths).toContain(
      '/audit-logs?dateFrom=2026-01-01&dateTo=2026-01-31&actor=am%40&action=asset.&entityType=asset&entityId=A-1&outcome=success&page=2&pageSize=50',
    );
    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/audit-log?dateFrom=2026-01-01&dateTo=2026-01-31&actor=am%40&action=asset.&entityType=asset&entityId=A-1&outcome=success&page=3',
    );
    expect(screen.getByLabelText('Outcome')).toBeTruthy();
    expect(screen.getByLabelText('Actor email')).toBeTruthy();
  });

  it('explains reversed dates without asking the API', async () => {
    const api = mockApi({ '/audit-logs': pageOf([ENTRY]) });

    await renderPage(view({ dateFrom: '2026-02-01', dateTo: '2026-01-01' }));

    expect(screen.getByText('Check the dates')).toBeTruthy();
    expect(api.paths.some((path) => path.startsWith('/audit-logs'))).toBe(false);
  });

  it('explains a filter the API refuses instead of showing not found', async () => {
    mockApi({ '/audit-logs': reply(400, apiError('VALIDATION_FAILED')) });

    await renderPage(view({ action: 'Asset.Create' }));

    expect(screen.getByText('Check the filters')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows an empty state when nothing matches', async () => {
    mockApi({ '/audit-logs': pageOf([]) });

    await renderPage(view());

    expect(screen.getByText('No entries')).toBeTruthy();
  });

  it('denies other roles and sends signed-out users to sign in', async () => {
    mockApi({ '/audit-logs': reply(403, apiError('FORBIDDEN')) });
    await renderPage(view());
    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
    cleanup();

    mockApi({ '/audit-logs': reply(401, apiError('UNAUTHENTICATED')) });
    expect(await pageExit(view())).toBe('/login');
  });
});
