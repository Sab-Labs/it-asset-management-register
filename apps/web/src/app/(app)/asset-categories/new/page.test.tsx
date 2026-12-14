import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderPage, userWith } from '@/testing/page-harness';
import NewCategoryPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const MANAGE = 'admin.categories.manage';

describe('new asset category page', () => {
  it('shows the create form to a manager', async () => {
    mockApi({ '/auth/me': userWith([MANAGE]) });

    await renderPage(NewCategoryPage());

    expect(screen.getByRole('heading', { name: 'New asset category' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create category' })).toBeTruthy();
  });

  it('denies a reader', async () => {
    mockApi({ '/auth/me': userWith(['categories.read']) });

    await renderPage(NewCategoryPage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create category' })).toBeNull();
  });
});
