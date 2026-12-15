import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssetCategory } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply, userWith } from '@/testing/page-harness';
import AssetCategoriesPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000ca01';
const MANAGE = 'admin.categories.manage';

const category: AssetCategory = {
  id: ID,
  code: 'LAPTOP',
  name: 'Laptops',
  description: null,
  customFieldDefinitions: [{ key: 'ram', label: 'RAM', type: 'number', required: true }],
  defaultUsefulLifeYears: null,
  defaultResidualPercent: null,
  isSystem: true,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

const custom: AssetCategory = {
  ...category,
  id: '00000000-0000-4000-8000-00000000ca02',
  code: 'DOCK',
  name: 'Docks',
  customFieldDefinitions: [],
  defaultUsefulLifeYears: null,
  defaultResidualPercent: null,
  isSystem: false,
};

describe('asset categories list page', () => {
  it('lists categories, marks defaults and offers New only to managers', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), '/asset-categories': pageOf([category, custom]) });

    await renderPage(AssetCategoriesPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'Laptops' }).getAttribute('href')).toBe(
      `/asset-categories/${ID}`,
    );
    expect(screen.getAllByText('Default').length).toBe(1);
    expect(screen.getByRole('link', { name: 'New category' })).toBeTruthy();
  });

  it('hides New from a reader', async () => {
    mockApi({ '/auth/me': userWith(['categories.read']), '/asset-categories': pageOf([custom]) });

    await renderPage(AssetCategoriesPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'Docks' })).toBeTruthy();
    expect(screen.queryByText('Default')).toBeNull();
    expect(screen.queryByRole('link', { name: 'New category' })).toBeNull();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), '/asset-categories': reply(403, apiError('FORBIDDEN')) });

    await renderPage(AssetCategoriesPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
