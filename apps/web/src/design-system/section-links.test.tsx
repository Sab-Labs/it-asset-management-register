import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionLinks } from './section-links';

vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

describe('SectionLinks', () => {
  it('names the group and marks only the current section', () => {
    render(
      <SectionLinks
        label="Register sections"
        links={[
          { href: '/one', label: 'One', isCurrent: false },
          { href: '/two', label: 'Two', isCurrent: true },
        ]}
      />,
    );

    const nav = within(screen.getByRole('navigation', { name: 'Register sections' }));
    const one = nav.getByRole('link', { name: 'One' });
    const two = nav.getByRole('link', { name: 'Two' });
    expect(one.getAttribute('href')).toBe('/one');
    expect(one.getAttribute('aria-current')).toBeNull();
    expect(two.getAttribute('aria-current')).toBe('page');
  });
});
