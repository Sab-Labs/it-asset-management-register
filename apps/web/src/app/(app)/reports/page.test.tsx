import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportSummary } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, renderPage, reply } from '@/testing/page-harness';
import ReportsPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const REPORT: ReportSummary = {
  id: 'maintenance-history',
  title: 'Maintenance history',
  dateFilter: 'Date raised',
  columns: [{ key: 'assetTag', label: 'Asset tag', type: 'text' }],
};

describe('reports page (RPT-F01)', () => {
  it('lists the reports the API offers this user', async () => {
    mockApi({ '/reports': [REPORT] });

    await renderPage(ReportsPage());

    expect(screen.getByRole('table', { name: 'Reports' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Maintenance history' }).getAttribute('href')).toBe(
      '/reports/maintenance-history',
    );
    expect(screen.getByText('Date raised')).toBeTruthy();
  });

  it('says so when the user may run no report', async () => {
    mockApi({ '/reports': reply(403, apiError('FORBIDDEN')) });

    await renderPage(ReportsPage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
