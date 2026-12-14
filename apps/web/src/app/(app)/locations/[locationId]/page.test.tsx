import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Location } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, params, renderPage, reply, userWith } from '@/testing/page-harness';
import LocationPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000c001';
const MANAGE = 'admin.locations.manage';

const location: Location = {
  id: ID,
  code: 'HQ',
  name: 'Head office',
  address: '1 Example Street',
  activeEmployeeCount: 4,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

describe('location record page', () => {
  const props = { params: params({ locationId: ID }), searchParams: params({}) };

  it('shows the details, the edit form and the status panel to a manager', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), [`/locations/${ID}`]: location });

    await renderPage(LocationPage(props));

    expect(screen.getByRole('heading', { name: 'Head office' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Status' })).toBeTruthy();
    expect(screen.queryByText('Created.')).toBeNull();
  });

  it('shows the details read-only to a reader', async () => {
    mockApi({
      '/auth/me': userWith(['locations.read']),
      [`/locations/${ID}`]: { ...location, address: null },
    });

    await renderPage(LocationPage(props));

    expect(screen.getByRole('heading', { name: 'Head office' })).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('confirms a record that was just created', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), [`/locations/${ID}`]: location });

    await renderPage(
      LocationPage({ params: params({ locationId: ID }), searchParams: params({ created: '1' }) }),
    );

    expect(screen.getByText('Created.')).toBeTruthy();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), [`/locations/${ID}`]: reply(403, apiError('FORBIDDEN')) });

    await renderPage(LocationPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown location', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      [`/locations/${ID}`]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(LocationPage(props))).toBe('notFound');
  });
});
