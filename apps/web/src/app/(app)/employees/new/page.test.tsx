import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Department } from '@/lib/api-types';
import { mockApi, pageOf, renderPage, userWith } from '@/testing/page-harness';
import NewEmployeePage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const MANAGE = 'admin.employees.manage';

const department: Department = {
  id: '00000000-0000-4000-8000-00000000d001',
  code: 'FIN',
  name: 'Finance',
  description: null,
  managerEmployeeId: null,
  managerName: null,
  activeEmployeeCount: 1,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('new employee page', () => {
  it('shows the create form with its choices to a manager', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      '/departments': pageOf([department]),
      '/locations': pageOf([]),
      '/employees': pageOf([]),
      '/users': pageOf([]),
    });

    await renderPage(NewEmployeePage());

    expect(screen.getByRole('heading', { name: 'New employee' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Finance (FIN)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create employee' })).toBeTruthy();
  });

  it('denies a reader without loading the choices', async () => {
    const api = mockApi({ '/auth/me': userWith(['employees.read']) });

    await renderPage(NewEmployeePage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
    expect(api.paths).toEqual(['/auth/me']);
  });
});
