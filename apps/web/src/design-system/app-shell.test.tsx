import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './app-shell';

const linkState = { pending: false };

vi.mock('next/navigation', () => ({ usePathname: () => '/users/123' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => linkState,
}));

afterEach(() => {
  cleanup();
  linkState.pending = false;
});

function renderShell(): void {
  render(
    <AppShell
      appName="IT Asset Register"
      links={[
        { href: '/', label: 'Dashboard' },
        { href: '/users', label: 'Users' },
      ]}
      userLabel="Test User"
      userDetail="Super Admin"
      footer={<button type="button">Sign out</button>}
    >
      <p>Page body</p>
    </AppShell>,
  );
}

describe('AppShell', () => {
  it('marks the section of the current page', () => {
    renderShell();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Users' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      within(nav).getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current'),
    ).toBeNull();
  });

  it('shows no loading mark while nothing is loading', () => {
    renderShell();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('announces loading on a link whose page is loading', () => {
    linkState.pending = true;
    renderShell();
    expect(screen.getAllByRole('status')[0]?.textContent).toBe('Loading');
  });

  it('shows a link badge with an accessible unread label, and none at zero (NOT-F01)', () => {
    const { rerender } = render(
      <AppShell
        appName="IT Asset Register"
        links={[
          { href: '/notifications', label: 'Notifications', badge: 3 },
          { href: '/users', label: 'Users', badge: 0 },
        ]}
        userLabel="Test User"
        userDetail="Employee"
        footer={null}
      >
        <p>Page body</p>
      </AppShell>,
    );
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(nav.getByRole('link', { name: 'Notifications (3 unread)' })).toBeTruthy();
    expect(nav.getByRole('link', { name: 'Users' })).toBeTruthy();

    rerender(
      <AppShell
        appName="IT Asset Register"
        links={[{ href: '/notifications', label: 'Notifications', badge: 150 }]}
        userLabel="Test User"
        userDetail="Employee"
        footer={null}
      >
        <p>Page body</p>
      </AppShell>,
    );
    expect(nav.getByRole('link', { name: 'Notifications (over 99 unread)' })).toBeTruthy();
  });

  it('offers a skip link to the main content', () => {
    renderShell();
    expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe(
      '#main',
    );
    expect(screen.getByText('Page body')).toBeTruthy();
  });
});
