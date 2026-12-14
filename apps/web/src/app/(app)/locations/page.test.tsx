import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Location } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply, userWith } from '@/testing/page-harness';
import LocationsPage from './page';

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
  address: null,
  activeEmployeeCount: 4,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

describe('locations list page', () => {
  it('lists locations and offers New only to managers', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), '/locations': pageOf([location]) });

    await renderPage(LocationsPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'Head office' }).getAttribute('href')).toBe(
      `/locations/${ID}`,
    );
    expect(screen.getByRole('cell', { name: '—' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'New location' })).toBeTruthy();
  });

  it('hides New from a reader', async () => {
    mockApi({ '/auth/me': userWith(['locations.read']), '/locations': pageOf([location]) });

    await renderPage(LocationsPage({ searchParams: params({}) }));

    expect(screen.queryByRole('link', { name: 'New location' })).toBeNull();
  });

  it('passes the filters to the API and says when nothing matches', async () => {
    const api = mockApi({ '/auth/me': userWith(['locations.read']), '/locations': pageOf([]) });

    await renderPage(LocationsPage({ searchParams: params({ search: 'HQ', isActive: 'false' }) }));

    expect(api.paths).toContain('/locations?search=HQ&isActive=false&page=1&pageSize=20');
    expect(screen.getByText('No locations found')).toBeTruthy();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), '/locations': reply(403, apiError('FORBIDDEN')) });

    await renderPage(LocationsPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
