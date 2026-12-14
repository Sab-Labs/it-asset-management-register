import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssetReturn, Assignment, Transfer } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply } from '@/testing/page-harness';
import MyAssetsPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const SELF = {
  id: '00000000-0000-4000-8000-0000000000e1',
  employeeCode: 'E-TEST',
  fullName: 'Test Person',
};
const ASSIGNMENT_ID = '00000000-0000-4000-8000-00000000b501';
const TRANSFER_ID = '00000000-0000-4000-8000-00000000f701';
const RETURN_ID = '00000000-0000-4000-8000-00000000c601';

const assignment: Assignment = {
  id: ASSIGNMENT_ID,
  status: 'pending_acknowledgement',
  asset: {
    id: '00000000-0000-4000-8000-00000000a501',
    assetTag: 'AST-LAPTOP-000001',
    name: 'Test laptop',
  },
  employee: SELF,
  allocatedOn: '2026-12-01',
  condition: 'good',
  remarks: null,
  allocatedBy: 'manager@example.test',
  allocatedAt: '2026-12-01T10:00:00.000Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  acknowledgedAt: null,
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const incoming: Transfer = {
  id: TRANSFER_ID,
  kind: 'employee',
  status: 'pending_acknowledgement',
  asset: {
    id: '00000000-0000-4000-8000-00000000a502',
    assetTag: 'AST-PHONE-000002',
    name: 'Test phone',
  },
  fromEmployee: {
    id: '00000000-0000-4000-8000-00000000e502',
    employeeCode: 'E-FROM',
    fullName: 'Giver Person',
  },
  toEmployee: SELF,
  fromDepartment: null,
  toDepartment: null,
  fromLocation: null,
  toLocation: null,
  fromAssignmentId: null,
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

const unacknowledgedReturn: AssetReturn = {
  id: RETURN_ID,
  status: 'pending_inspection',
  assignmentId: '00000000-0000-4000-8000-00000000b502',
  asset: {
    id: '00000000-0000-4000-8000-00000000a503',
    assetTag: 'AST-MONITOR-000003',
    name: 'Test monitor',
  },
  employee: SELF,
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

const acknowledgedReturn: AssetReturn = {
  ...unacknowledgedReturn,
  id: '00000000-0000-4000-8000-00000000c602',
  asset: {
    id: '00000000-0000-4000-8000-00000000a504',
    assetTag: 'AST-DOCK-000004',
    name: 'Test dock',
  },
  acknowledgedAt: '2026-12-05T12:00:00.000Z',
};

describe('my assets page', () => {
  it('lists my allocations, incoming transfers and returns with what I can acknowledge', async () => {
    const api = mockApi({
      '/me/assignments': pageOf([assignment]),
      '/me/returns': pageOf([unacknowledgedReturn, acknowledgedReturn]),
      '/me/transfers': pageOf([incoming]),
    });

    await renderPage(MyAssetsPage({ searchParams: params({}) }));

    expect(
      screen.getByRole('link', { name: 'AST-LAPTOP-000001 · Test laptop' }).getAttribute('href'),
    ).toBe(`/assignments/${ASSIGNMENT_ID}`);
    expect(screen.getByRole('heading', { name: 'Incoming transfers' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'AST-PHONE-000002 · Test phone' }).getAttribute('href'),
    ).toBe(`/transfers/${TRANSFER_ID}`);
    expect(screen.getByText('Giver Person (E-FROM)')).toBeTruthy();
    // One for the allocation, one for the incoming transfer.
    expect(screen.getAllByRole('button', { name: 'Acknowledge receipt' })).toHaveLength(2);
    expect(
      screen.getByRole('link', { name: 'AST-MONITOR-000003 · Test monitor' }).getAttribute('href'),
    ).toBe(`/returns/${RETURN_ID}`);
    expect(screen.getAllByRole('button', { name: 'Acknowledge return' })).toHaveLength(1);
    expect(screen.getByText('Acknowledged')).toBeTruthy();
    expect(api.paths).toContain('/me/transfers?status=pending_acknowledgement&pageSize=20');
  });

  it('says so when nothing is allocated, incoming or returned', async () => {
    const api = mockApi({
      '/me/assignments': pageOf([]),
      '/me/returns': pageOf([]),
      '/me/transfers': pageOf([]),
    });

    await renderPage(MyAssetsPage({ searchParams: params({ page: '2' }) }));

    expect(api.paths).toContain('/me/assignments?page=2&pageSize=20');
    expect(screen.getByText('No assets allocated to you')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Incoming transfers' })).toBeNull();
    expect(screen.getByText('You have not returned any assets.')).toBeTruthy();
  });

  it('still shows my allocations when returns and transfers are refused', async () => {
    mockApi({
      '/me/assignments': pageOf([{ ...assignment, status: 'active' }]),
      '/me/returns': reply(403, apiError('FORBIDDEN')),
      '/me/transfers': reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(MyAssetsPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'AST-LAPTOP-000001 · Test laptop' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Acknowledge receipt' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Incoming transfers' })).toBeNull();
    expect(screen.getByText('You have not returned any assets.')).toBeTruthy();
  });

  it('links to the next page of my allocations', async () => {
    mockApi({
      '/me/assignments': { ...pageOf([assignment]), totalItems: 21, totalPages: 2 },
      '/me/returns': pageOf([]),
      '/me/transfers': pageOf([]),
    });

    await renderPage(MyAssetsPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/my-assets?page=2',
    );
  });

  it('says access is denied on a 403, without reading returns or transfers', async () => {
    const api = mockApi({ '/me/assignments': reply(403, apiError('FORBIDDEN')) });

    await renderPage(MyAssetsPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
    expect(api.paths).toEqual(['/me/assignments?page=1&pageSize=20']);
  });
});
