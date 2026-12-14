import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, pageOf, renderPage, userWith } from '@/testing/page-harness';
import NewDepartmentPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const MANAGE = 'admin.departments.manage';

describe('new department page', () => {
  it('shows the create form to a manager', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]), '/employees': pageOf([]) });

    await renderPage(NewDepartmentPage());

    expect(screen.getByRole('button', { name: 'Create department' })).toBeTruthy();
  });

  it('denies a reader', async () => {
    mockApi({ '/auth/me': userWith(['departments.read']) });

    await renderPage(NewDepartmentPage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
