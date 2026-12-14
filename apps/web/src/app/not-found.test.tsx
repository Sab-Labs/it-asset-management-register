import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NotFound from './not-found';

vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

describe('not found page', () => {
  it('explains the missing page and links back to the dashboard', () => {
    render(<NotFound />);

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the dashboard' }).getAttribute('href')).toBe(
      '/',
    );
  });
});
