import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Transfer } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import TransfersPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000f701';

const transfer: Transfer = {
  id: ID,
  kind: 'employee',
  status: 'pending_approval',
  asset: {
    id: '00000000-0000-4000-8000-00000000a501',
    assetTag: 'AST-LAPTOP-000001',
    name: 'Test laptop',
  },
  fromEmployee: {
    id: '00000000-0000-4000-8000-00000000e502',
    employeeCode: 'E-FROM',
    fullName: 'Giver Person',
  },
  toEmployee: {
    id: '00000000-0000-4000-8000-00000000e503',
    employeeCode: 'E-TO',
    fullName: 'Receiver Person',
  },
  fromDepartment: null,
  toDepartment: null,
  fromLocation: null,
  toLocation: null,
  fromAssignmentId: '00000000-0000-4000-8000-00000000b501',
  toAssignmentId: null,
  transferDate: '2026-12-07',
  reason: 'Team change',
  requestedBy: 'manager@example.test',
  requestedAt: '2026-12-07T10:00:00.000Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  acknowledgedAt: null,
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  completedAt: null,
  updatedAt: '2026-12-07T10:00:00.000Z',
};

describe('transfers list page', () => {
  it('lists transfers with where each asset moves', async () => {
    mockApi({ '/transfers': pageOf([transfer]) });

    await renderPage(TransfersPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'AST-LAPTOP-000001' }).getAttribute('href')).toBe(
      `/transfers/${ID}`,
    );
    expect(screen.getByText('Giver Person (E-FROM)')).toBeTruthy();
    expect(screen.getByText('Receiver Person (E-TO)')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Transfers' })).toBeTruthy();
  });

  it('passes the filters to the API and says when nothing matches', async () => {
    const api = mockApi({ '/transfers': pageOf([]) });

    await renderPage(
      TransfersPage({
        searchParams: params({
          status: 'pending_approval',
          kind: 'employee',
          assetId: 'a-1',
          employeeId: 'e-1',
        }),
      }),
    );

    expect(api.paths).toContain(
      '/transfers?status=pending_approval&kind=employee&assetId=a-1&employeeId=e-1&page=1&pageSize=20',
    );
    expect(screen.getByText('No transfers found')).toBeTruthy();
  });

  it('keeps the filters in the page links', async () => {
    mockApi({ '/transfers': { ...pageOf([transfer]), totalItems: 21, totalPages: 2 } });

    await renderPage(TransfersPage({ searchParams: params({ kind: 'employee' }) }));

    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/transfers?kind=employee&page=2',
    );
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/transfers': reply(403, apiError('FORBIDDEN')) });

    await renderPage(TransfersPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
