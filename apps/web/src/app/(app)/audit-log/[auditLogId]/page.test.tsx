import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuditLogEntry } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, params, renderPage, reply } from '@/testing/page-harness';
import AuditLogEntryPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-0000000000a1';
const ENTRY: AuditLogEntry = {
  id: ID,
  createdAt: '2026-01-12T09:00:00.000Z',
  actor: null,
  action: 'auth.login',
  entityType: 'user',
  entityId: null,
  outcome: 'failure',
  ipAddress: '10.0.0.9',
  traceId: 'trace-d',
  metadata: { reason: 'invalid_credentials' },
};

const view = (auditLogId = ID) => AuditLogEntryPage({ params: params({ auditLogId }) });

describe('audit log entry page (AUD-F02)', () => {
  it('shows every field and the recorded details', async () => {
    const api = mockApi({ [`/audit-logs/${ID}`]: ENTRY });

    await renderPage(view());

    expect(api.paths).toContain(`/audit-logs/${ID}`);
    expect(screen.getByRole('heading', { name: 'auth.login' })).toBeTruthy();
    expect(screen.getByText('System')).toBeTruthy();
    expect(screen.getByText('user')).toBeTruthy();
    expect(screen.getByText('Failure')).toBeTruthy();
    expect(screen.getByText('10.0.0.9')).toBeTruthy();
    expect(screen.getByText('trace-d')).toBeTruthy();
    expect(screen.getByText('reason')).toBeTruthy();
    expect(screen.getByText('invalid_credentials')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the audit log' })).toBeTruthy();
  });

  it('says when no details, address or trace were recorded', async () => {
    mockApi({
      [`/audit-logs/${ID}`]: {
        ...ENTRY,
        actor: { id: ID, email: 'admin@example.test' },
        outcome: 'success',
        ipAddress: null,
        traceId: null,
        metadata: null,
      },
    });

    await renderPage(view());

    expect(screen.getByText('admin@example.test')).toBeTruthy();
    expect(screen.getByText('Success')).toBeTruthy();
    expect(screen.getByText('No details were recorded.')).toBeTruthy();
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('is not found for an unknown or malformed id', async () => {
    mockApi({ [`/audit-logs/${ID}`]: reply(404, apiError('NOT_FOUND')) });
    expect(await pageExit(view())).toBe('notFound');

    mockApi({ '/audit-logs/not-a-uuid': reply(400, apiError('VALIDATION_FAILED')) });
    expect(await pageExit(view('not-a-uuid'))).toBe('notFound');
  });

  it('denies other roles', async () => {
    mockApi({ [`/audit-logs/${ID}`]: reply(403, apiError('FORBIDDEN')) });

    await renderPage(view());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
