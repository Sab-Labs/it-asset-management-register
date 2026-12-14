import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Department } from '@/lib/api-types';
import { mockApi, pageOf, params, renderPage, userWith } from '@/testing/page-harness';
import DepartmentsPage from './page';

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

describe('departments list page', () => {
  it('lists departments and offers New only to managers', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), '/departments': pageOf([department]) });

    await renderPage(DepartmentsPage({ searchParams: params({}) }));

    expect(screen.getByRole('link', { name: 'Finance' }).getAttribute('href')).toBe(
      `/departments/${ID}`,
    );
    expect(screen.getByRole('link', { name: 'New department' })).toBeTruthy();
  });

  it('hides New from a reader', async () => {
    mockApi({ '/auth/me': userWith(['departments.read']), '/departments': pageOf([department]) });

    await renderPage(DepartmentsPage({ searchParams: params({}) }));

    expect(screen.queryByRole('link', { name: 'New department' })).toBeNull();
  });
});
