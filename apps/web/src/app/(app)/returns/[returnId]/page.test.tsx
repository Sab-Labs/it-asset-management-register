import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssetReturn } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, params, renderPage, reply, userWith } from '@/testing/page-harness';
import ReturnPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000c601';
const SELF = {
  id: '00000000-0000-4000-8000-0000000000e1',
  employeeCode: 'E-TEST',
  fullName: 'Test Person',
};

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
  missingItems: 'Charger',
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
  status: 'completed',
  inspectionOutcome: 'available',
  inspectionCondition: 'good',
  inspectionNotes: 'All fine',
  inspectedBy: 'inspector@example.test',
  inspectedAt: '2026-12-06T10:00:00.000Z',
};

const path = `/returns/${ID}`;

describe('return record page', () => {
  const props = { params: params({ returnId: ID }) };

  it('offers the inspection form for a return awaiting inspection', async () => {
    mockApi({ '/auth/me': userWith(['assignments.read', 'returns.manage']), [path]: pending });

    await renderPage(ReturnPage(props));

    expect(screen.getByRole('heading', { name: 'Return record' })).toBeTruthy();
    expect(screen.getByText('AST-LAPTOP-000001 from Holder Person')).toBeTruthy();
    expect(screen.getByText('Charger')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Inspect returned asset' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to returns' }).getAttribute('href')).toBe(
      '/returns',
    );
    expect(screen.getByRole('button', { name: 'Print' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Acknowledge return' })).toBeNull();
  });

  it('shows the outcome of a completed inspection, with no form', async () => {
    mockApi({ '/auth/me': userWith(['assignments.read', 'returns.manage']), [path]: completed });

    await renderPage(ReturnPage(props));

    expect(screen.getByText('All fine')).toBeTruthy();
    expect(screen.getByText('inspector@example.test')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Inspect returned asset' })).toBeNull();
  });

  it('shows a reader the record without the inspection form', async () => {
    mockApi({ '/auth/me': userWith(['assignments.read']), [path]: pending });

    await renderPage(ReturnPage(props));

    expect(screen.queryByRole('form', { name: 'Inspect returned asset' })).toBeNull();
  });

  it('lets the returner acknowledge but never inspect their own return', async () => {
    mockApi({
      '/auth/me': userWith(['returns.manage', 'returns.acknowledge']),
      [path]: { ...pending, employee: SELF },
    });

    await renderPage(ReturnPage(props));

    expect(screen.getByRole('button', { name: 'Acknowledge return' })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Inspect returned asset' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to my assets' }).getAttribute('href')).toBe(
      '/my-assets',
    );
  });

  it('does not offer a second acknowledgement', async () => {
    mockApi({
      '/auth/me': userWith(['returns.acknowledge']),
      [path]: { ...completed, employee: SELF, acknowledgedAt: '2026-12-06T12:00:00.000Z' },
    });

    await renderPage(ReturnPage(props));

    expect(screen.queryByRole('button', { name: 'Acknowledge return' })).toBeNull();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), [path]: reply(403, apiError('FORBIDDEN')) });

    await renderPage(ReturnPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown or out-of-scope return', async () => {
    mockApi({
      '/auth/me': userWith(['assignments.read']),
      [path]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(ReturnPage(props))).toBe('notFound');
  });
});
