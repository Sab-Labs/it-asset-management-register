import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Assignment } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import AssignmentsPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000b501';

const assignment: Assignment = {
  id: ID,
  status: 'active',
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
  allocatedOn: '2026-12-01',
  condition: 'good',
  remarks: null,
  allocatedBy: 'manager@example.test',
  allocatedAt: '2026-12-01T10:00:00.000Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  acknowledgedAt: '2026-12-01T12:00:00.000Z',
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  updatedAt: '2026-12-01T12:00:00.000Z',
};

describe('assignments list page', () => {
  it('lists assignments with a link to each record', async () => {
    mockApi({ '/assignments': pageOf([assignment]) });

    await renderPage(AssignmentsPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'AST-LAPTOP-000001' }).getAttribute('href')).toBe(
      `/assignments/${ID}`,
    );
    expect(screen.getByText('Holder Person (E-HOLD)')).toBeTruthy();
    expect(screen.getByText('1 Dec 2026')).toBeTruthy();
  });

  it('passes the filters to the API and says when nothing matches', async () => {
    const api = mockApi({ '/assignments': pageOf([]) });

    await renderPage(
      AssignmentsPage({
        searchParams: params({ status: 'pending_approval', employeeId: 'e-1', assetId: 'a-1' }),
      }),
    );

    expect(api.paths).toContain(
      '/assignments?status=pending_approval&employeeId=e-1&assetId=a-1&page=1&pageSize=20',
    );
    expect(screen.getByText('No assignments found')).toBeTruthy();
  });

  it('keeps the filters in the page links', async () => {
    mockApi({ '/assignments': { ...pageOf([assignment]), totalItems: 21, totalPages: 2 } });

    await renderPage(AssignmentsPage({ searchParams: params({ status: 'active' }) }));

    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/assignments?status=active&page=2',
    );
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/assignments': reply(403, apiError('FORBIDDEN')) });

    await renderPage(AssignmentsPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
