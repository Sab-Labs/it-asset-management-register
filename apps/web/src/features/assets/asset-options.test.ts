import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssetCategory } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, reply } from '@/testing/page-harness';
import { activeCategories } from './asset-options';

vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);

afterEach(() => {
  vi.unstubAllGlobals();
});

const QUERY = '/asset-categories?isActive=true&pageSize=100&sortBy=name';

const laptops: AssetCategory = {
  id: '00000000-0000-4000-8000-00000000c001',
  code: 'LAPTOP',
  name: 'Laptops',
  description: null,
  customFieldDefinitions: [],
  defaultUsefulLifeYears: null,
  defaultResidualPercent: null,
  isSystem: false,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('activeCategories', () => {
  it('reads the active categories by name', async () => {
    const { paths } = mockApi({ [QUERY]: pageOf([laptops]) });

    expect(await activeCategories()).toEqual([laptops]);
    expect(paths).toEqual([QUERY]);
  });

  it('offers no categories when the read fails', async () => {
    mockApi({ [QUERY]: reply(403, apiError('FORBIDDEN')) });

    expect(await activeCategories()).toEqual([]);
  });
});
