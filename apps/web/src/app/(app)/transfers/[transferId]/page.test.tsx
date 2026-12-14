import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Transfer } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, params, renderPage, reply, userWith } from '@/testing/page-harness';
import TransferPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000f701';
const SELF = {
  id: '00000000-0000-4000-8000-0000000000e1',
  employeeCode: 'E-TEST',
  fullName: 'Test Person',
};

const pendingApproval: Transfer = {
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

const path = `/transfers/${ID}`;

describe('transfer record page', () => {
  const props = { params: params({ transferId: ID }) };

  it('offers approve, reject and cancel to an approver who also manages transfers', async () => {
    mockApi({
      '/auth/me': userWith(['transfers.read', 'transfers.approve', 'transfers.manage']),
      [path]: pendingApproval,
    });

    await renderPage(TransferPage(props));

    expect(screen.getByRole('heading', { name: 'Transfer record' })).toBeTruthy();
    // Once in the header and once in the record.
    expect(screen.getAllByText('AST-LAPTOP-000001 · Test laptop')).toHaveLength(2);
    expect(screen.getByText('Team change')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to transfers' }).getAttribute('href')).toBe(
      '/transfers',
    );
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel transfer' })).toBeTruthy();
  });

  it('shows a reader the record without actions', async () => {
    mockApi({ '/auth/me': userWith(['transfers.read']), [path]: pendingApproval });

    await renderPage(TransferPage(props));

    expect(screen.getByRole('heading', { name: 'Transfer record' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel transfer' })).toBeNull();
  });

  it('never lets the receiver approve their own transfer', async () => {
    mockApi({
      '/auth/me': userWith(['transfers.approve', 'assignments.acknowledge']),
      [path]: { ...pendingApproval, toEmployee: SELF },
    });

    await renderPage(TransferPage(props));

    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to my assets' }).getAttribute('href')).toBe(
      '/my-assets',
    );
  });

  it('lets the receiver acknowledge a transfer awaiting acknowledgement', async () => {
    mockApi({
      '/auth/me': userWith(['assignments.acknowledge']),
      [path]: {
        ...pendingApproval,
        status: 'pending_acknowledgement',
        toEmployee: SELF,
        decidedBy: 'approver@example.test',
        decidedAt: '2026-12-07T11:00:00.000Z',
      },
    });

    await renderPage(TransferPage(props));

    expect(screen.getByRole('button', { name: 'Acknowledge receipt' })).toBeTruthy();
    expect(screen.getByText('approver@example.test')).toBeTruthy();
  });

  it('does not let anyone but the receiver acknowledge', async () => {
    mockApi({
      '/auth/me': userWith(['transfers.read', 'assignments.acknowledge']),
      [path]: { ...pendingApproval, status: 'pending_acknowledgement' },
    });

    await renderPage(TransferPage(props));

    expect(screen.queryByRole('button', { name: 'Acknowledge receipt' })).toBeNull();
  });

  it('offers nothing on a cancelled transfer', async () => {
    mockApi({
      '/auth/me': userWith(['transfers.read', 'transfers.approve', 'transfers.manage']),
      [path]: {
        ...pendingApproval,
        status: 'cancelled',
        cancelledBy: 'manager@example.test',
        cancelledAt: '2026-12-08T10:00:00.000Z',
        cancelReason: 'No longer needed',
      },
    });

    await renderPage(TransferPage(props));

    expect(screen.getByText('No longer needed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel transfer' })).toBeNull();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), [path]: reply(403, apiError('FORBIDDEN')) });

    await renderPage(TransferPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown or out-of-scope transfer', async () => {
    mockApi({
      '/auth/me': userWith(['transfers.read']),
      [path]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(TransferPage(props))).toBe('notFound');
  });
});
