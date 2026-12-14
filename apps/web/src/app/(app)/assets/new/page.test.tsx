import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, pageOf, renderPage, userWith } from '@/testing/page-harness';
import NewAssetPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

describe('register asset page', () => {
  it('shows the registration form to an asset manager', async () => {
    mockApi({
      '/auth/me': userWith(['assets.manage']),
      '/asset-categories': pageOf([]),
      '/locations': pageOf([]),
      '/departments': pageOf([]),
    });

    await renderPage(NewAssetPage());

    expect(screen.getByRole('heading', { name: 'Register asset' })).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Register asset' })).toBeTruthy();
  });

  it('denies a reader without loading any choices', async () => {
    const api = mockApi({ '/auth/me': userWith(['assets.read']) });

    await renderPage(NewAssetPage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
    expect(api.paths).toEqual(['/auth/me']);
  });
});
