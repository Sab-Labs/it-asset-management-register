import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Notification } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import NotificationsPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const unread: Notification = {
  id: '00000000-0000-4000-8000-00000000f101',
  type: 'asset_allocated',
  title: 'Asset allocated',
  message: 'AST-LAPTOP-000001 (Test laptop) was allocated.',
  assetId: '00000000-0000-4000-8000-00000000a501',
  entityType: 'assignment',
  entityId: '00000000-0000-4000-8000-00000000b501',
  readAt: null,
  createdAt: '2026-12-15T09:00:00.000Z',
};

const read: Notification = {
  ...unread,
  id: '00000000-0000-4000-8000-00000000f102',
  type: 'warranty_expiry',
  title: 'Warranty ending',
  entityType: null,
  entityId: null,
  assetId: null,
  readAt: '2026-12-15T10:00:00.000Z',
};

describe('notifications page (NOT-F02, NOT-F04)', () => {
  it('lists your notifications with unread ones marked and links to their records', async () => {
    const api = mockApi({ '/notifications': pageOf([unread, read]) });

    await renderPage(NotificationsPage({ searchParams: params({}) }));

    expect(api.paths).toContain('/notifications?page=1&pageSize=20');
    const table = within(screen.getByRole('table', { name: 'Notifications' }));
    expect(table.getByRole('link', { name: 'Asset allocated' }).getAttribute('href')).toBe(
      `/assignments/${unread.entityId ?? ''}`,
    );
    expect(table.getByText('Warranty ending')).toBeTruthy();
    expect(table.queryByRole('link', { name: 'Warranty ending' })).toBeNull();
    expect(table.getByText('Unread')).toBeTruthy();
    expect(table.getByText('Read')).toBeTruthy();
    expect(table.getAllByRole('button', { name: 'Mark read' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Mark all read' })).toBeTruthy();
  });

  it('passes the filter and page to the API and offers no mark-all without unread items', async () => {
    const api = mockApi({ '/notifications': pageOf([read]) });

    await renderPage(NotificationsPage({ searchParams: params({ status: 'read', page: '2' }) }));

    expect(api.paths).toContain('/notifications?status=read&page=2&pageSize=20');
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
  });

  it('explains an empty list', async () => {
    mockApi({ '/notifications': pageOf([]) });

    await renderPage(NotificationsPage({ searchParams: params({}) }));

    expect(screen.getByText('No notifications')).toBeTruthy();
  });

  it('says access is denied when the API refuses', async () => {
    mockApi({ '/notifications': reply(403, apiError('FORBIDDEN')) });

    await renderPage(NotificationsPage({ searchParams: params({}) }));

    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
