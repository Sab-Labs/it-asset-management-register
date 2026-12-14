import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, OrganizationSettings } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, params, renderPage, reply, userWith } from '@/testing/page-harness';
import AssignmentPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000b501';
const SELF_ID = '00000000-0000-4000-8000-0000000000e1';

const active: Assignment = {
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

const settings: OrganizationSettings = {
  name: 'Example Org',
  currency: 'EUR',
  timeZone: 'UTC',
  assetTagPrefix: 'AST',
  allocationApprovalEnabled: true,
  warrantyReminderDays: [30],
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const path = `/assignments/${ID}`;

describe('allocation record page', () => {
  const props = { params: params({ assignmentId: ID }) };

  it('offers the return form to a return processor who is not the holder', async () => {
    const api = mockApi({
      '/auth/me': userWith(['assignments.read', 'returns.manage']),
      [path]: active,
      '/settings': settings,
    });

    await renderPage(AssignmentPage(props));

    expect(screen.getByRole('heading', { name: 'Allocation record' })).toBeTruthy();
    expect(screen.getByText('AST-LAPTOP-000001 to Holder Person')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to assignments' }).getAttribute('href')).toBe(
      '/assignments',
    );
    expect(screen.getByRole('form', { name: 'Process return' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Print' })).toBeTruthy();
    expect(api.paths).toContain('/settings');
  });

  it('never offers the holder the return of their own asset', async () => {
    const own: Assignment = {
      ...active,
      employee: { id: SELF_ID, employeeCode: 'E-TEST', fullName: 'Test Person' },
    };
    const api = mockApi({ '/auth/me': userWith(['returns.manage']), [path]: own });

    await renderPage(AssignmentPage(props));

    expect(screen.queryByRole('form', { name: 'Process return' })).toBeNull();
    expect(api.paths).not.toContain('/settings');
    expect(screen.getByRole('link', { name: 'Back to my assets' }).getAttribute('href')).toBe(
      '/my-assets',
    );
  });

  it('shows a reader the record without a return form', async () => {
    const api = mockApi({ '/auth/me': userWith(['assignments.read']), [path]: active });

    await renderPage(AssignmentPage(props));

    expect(screen.getByText('Holder Person (E-HOLD)')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Process return' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(api.paths).not.toContain('/settings');
  });

  it('offers approve, reject and cancel on a pending approval', async () => {
    mockApi({
      '/auth/me': userWith(['assignments.read', 'assignments.approve', 'assignments.manage']),
      [path]: { ...active, status: 'pending_approval', acknowledgedAt: null },
    });

    await renderPage(AssignmentPage(props));

    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel allocation' })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Process return' })).toBeNull();
  });

  it('lets the holder acknowledge an allocation awaiting acknowledgement', async () => {
    const pending: Assignment = {
      ...active,
      status: 'pending_acknowledgement',
      employee: { id: SELF_ID, employeeCode: 'E-TEST', fullName: 'Test Person' },
      decidedBy: 'approver@example.test',
      decidedAt: '2026-12-01T11:00:00.000Z',
      decisionReason: null,
      acknowledgedAt: null,
    };
    mockApi({ '/auth/me': userWith(['assignments.acknowledge']), [path]: pending });

    await renderPage(AssignmentPage(props));

    expect(screen.getByRole('button', { name: 'Acknowledge receipt' })).toBeTruthy();
    expect(screen.getByText('approver@example.test')).toBeTruthy();
    expect(screen.getByText('Not yet')).toBeTruthy();
  });

  it('does not let someone else acknowledge the allocation', async () => {
    mockApi({
      '/auth/me': userWith(['assignments.acknowledge']),
      [path]: { ...active, status: 'pending_acknowledgement', acknowledgedAt: null },
    });

    await renderPage(AssignmentPage(props));

    expect(screen.queryByRole('button', { name: 'Acknowledge receipt' })).toBeNull();
  });

  it('shows the cancellation on a cancelled allocation, with no actions', async () => {
    mockApi({
      '/auth/me': userWith(['assignments.read', 'assignments.manage', 'returns.manage']),
      [path]: {
        ...active,
        status: 'cancelled',
        acknowledgedAt: null,
        cancelledBy: 'manager@example.test',
        cancelledAt: '2026-12-02T10:00:00.000Z',
        cancelReason: 'Ordered by mistake',
      },
    });

    await renderPage(AssignmentPage(props));

    expect(screen.getByText('Ordered by mistake')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel allocation' })).toBeNull();
    expect(screen.queryByRole('form', { name: 'Process return' })).toBeNull();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), [path]: reply(403, apiError('FORBIDDEN')) });

    await renderPage(AssignmentPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown or out-of-scope allocation', async () => {
    mockApi({
      '/auth/me': userWith(['assignments.read']),
      [path]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(AssignmentPage(props))).toBe('notFound');
  });
});
