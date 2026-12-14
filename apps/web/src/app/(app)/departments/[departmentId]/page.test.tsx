import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Department } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import {
  mockApi,
  pageExit,
  pageOf,
  params,
  renderPage,
  reply,
  userWith,
} from '@/testing/page-harness';
import DepartmentPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000d001';
const MANAGE = 'admin.departments.manage';

const department: Department = {
  id: ID,
  code: 'FIN',
  name: 'Finance',
  description: null,
  managerEmployeeId: null,
  managerName: null,
  activeEmployeeCount: 3,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

describe('department record page', () => {
  const props = { params: params({ departmentId: ID }), searchParams: params({}) };

  it('shows the details and the edit form to a manager', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      [`/departments/${ID}`]: department,
      '/employees': pageOf([]),
    });

    await renderPage(DepartmentPage(props));

    expect(screen.getByRole('heading', { name: 'Finance' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });

  it('shows the details read-only to a reader, without loading edit choices', async () => {
    const api = mockApi({
      '/auth/me': userWith(['departments.read']),
      [`/departments/${ID}`]: department,
    });

    await renderPage(DepartmentPage(props));

    expect(screen.getByRole('heading', { name: 'Finance' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(api.paths.some((path) => path.startsWith('/employees'))).toBe(false);
  });

  it('says access is denied on a 403', async () => {
    mockApi({
      '/auth/me': userWith([]),
      [`/departments/${ID}`]: reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(DepartmentPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown department', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      [`/departments/${ID}`]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(DepartmentPage(props))).toBe('notFound');
  });
});
