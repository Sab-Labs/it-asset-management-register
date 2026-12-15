import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssetCategory } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, params, renderPage, reply, userWith } from '@/testing/page-harness';
import CategoryPage from './page';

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
  customFieldDefinitions: [
    { key: 'ram', label: 'RAM', type: 'number', required: true },
    { key: 'colour', label: 'Colour', type: 'text', required: false },
  ],
  defaultUsefulLifeYears: null,
  defaultResidualPercent: null,
  isSystem: true,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

describe('asset category record page', () => {
  const props = { params: params({ categoryId: ID }), searchParams: params({}) };

  it('shows the details, the edit form and the status panel to a manager', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), [`/asset-categories/${ID}`]: category });

    await renderPage(CategoryPage(props));

    expect(screen.getByRole('heading', { name: 'Laptops' })).toBeTruthy();
    expect(screen.getByText('Asset category LAPTOP · default')).toBeTruthy();
    expect(screen.getByText('RAM (number, required); Colour (text)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Status' })).toBeTruthy();
    expect(screen.queryByText('Created.')).toBeNull();
  });

  it('shows the depreciation defaults and fills them into the form (DPR-F05)', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      [`/asset-categories/${ID}`]: {
        ...category,
        defaultUsefulLifeYears: 4,
        defaultResidualPercent: '10.00',
      },
    });

    await renderPage(CategoryPage(props));

    expect(screen.getByText('4 years')).toBeTruthy();
    expect(screen.getByText('10.00% of cost')).toBeTruthy();
    expect(
      screen.getByLabelText<HTMLInputElement>('Default residual value (% of cost)').value,
    ).toBe('10.00');
  });

  it('says when no depreciation defaults are set', async () => {
    mockApi({ '/auth/me': userWith(['categories.read']), [`/asset-categories/${ID}`]: category });

    await renderPage(CategoryPage(props));

    expect(screen.getAllByText('Not set')).toHaveLength(2);
  });

  it('shows the details read-only to a reader', async () => {
    mockApi({
      '/auth/me': userWith(['categories.read']),
      [`/asset-categories/${ID}`]: {
        ...category,
        defaultUsefulLifeYears: null,
        defaultResidualPercent: null,
        isSystem: false,
        description: 'Portable computers',
        customFieldDefinitions: [],
      },
    });

    await renderPage(CategoryPage(props));

    expect(screen.getByText('Asset category LAPTOP')).toBeTruthy();
    expect(screen.getByText('Portable computers')).toBeTruthy();
    expect(screen.getByText('None')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('confirms a record that was just created', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), [`/asset-categories/${ID}`]: category });

    await renderPage(
      CategoryPage({ params: params({ categoryId: ID }), searchParams: params({ created: '1' }) }),
    );

    expect(screen.getByText('Created.')).toBeTruthy();
  });

  it('says access is denied on a 403', async () => {
    mockApi({
      '/auth/me': userWith([]),
      [`/asset-categories/${ID}`]: reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(CategoryPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown category', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      [`/asset-categories/${ID}`]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(CategoryPage(props))).toBe('notFound');
  });
});
