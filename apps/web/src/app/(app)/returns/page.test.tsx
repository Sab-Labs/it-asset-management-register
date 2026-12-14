import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssetReturn } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import ReturnsPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000c601';

const pending: AssetReturn = {
  id: ID,
  status: 'pending_inspection',
  assignmentId: '00000000-0000-4000-8000-00000000b501',
  asset: {
    id: '00000000-0000-4000-8000-00000000a501',
    assetTag: 'AST-LAPTOP-000001',
    name: 'Test laptop',
  },
  employee: {
    id: '00000000-0000-4000-8000-00000000e502',
    employeeCode: 'E-HOLD',
    fullName: 'Holder Person',
  },
  returnedOn: '2026-12-05',
  condition: 'good',
  missingItems: null,
  damageNotes: null,
  remarks: null,
  processedBy: 'manager@example.test',
  processedAt: '2026-12-05T10:00:00.000Z',
  inspectionOutcome: null,
  inspectionCondition: null,
  inspectionNotes: null,
  inspectedBy: null,
  inspectedAt: null,
  acknowledgedAt: null,
  updatedAt: '2026-12-05T10:00:00.000Z',
};

const completed: AssetReturn = {
  ...pending,
  id: '00000000-0000-4000-8000-00000000c602',
  status: 'completed',
  asset: {
    id: '00000000-0000-4000-8000-00000000a502',
    assetTag: 'AST-PHONE-000002',
    name: 'Test phone',
  },
  inspectionOutcome: 'maintenance',
  inspectionCondition: 'damaged',
  inspectedBy: 'inspector@example.test',
  inspectedAt: '2026-12-06T10:00:00.000Z',
};

describe('returns list page', () => {
  it('lists returns with their inspection outcome', async () => {
    mockApi({ '/returns': pageOf([pending, completed]) });

    await renderPage(ReturnsPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'AST-LAPTOP-000001' }).getAttribute('href')).toBe(
      `/returns/${ID}`,
    );
    expect(screen.getByRole('link', { name: 'AST-PHONE-000002' })).toBeTruthy();
    expect(screen.getAllByText('Holder Person (E-HOLD)')).toHaveLength(2);
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getByText('Needs maintenance')).toBeTruthy();
  });

  it('passes the filters to the API and says when nothing matches', async () => {
    const api = mockApi({ '/returns': pageOf([]) });

    await renderPage(
      ReturnsPage({
        searchParams: params({ status: 'pending_inspection', employeeId: 'e-1', assetId: 'a-1' }),
      }),
    );

    expect(api.paths).toContain(
      '/returns?status=pending_inspection&employeeId=e-1&assetId=a-1&page=1&pageSize=20',
    );
    expect(screen.getByText('No returns found')).toBeTruthy();
  });

  it('keeps the filters in the page links', async () => {
    mockApi({ '/returns': { ...pageOf([pending]), totalItems: 21, totalPages: 2 } });

    await renderPage(ReturnsPage({ searchParams: params({ status: 'pending_inspection' }) }));

    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/returns?status=pending_inspection&page=2',
    );
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/returns': reply(403, apiError('FORBIDDEN')) });

    await renderPage(ReturnsPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
