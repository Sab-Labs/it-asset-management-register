import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell, isCurrent } from './app-shell';
import type { NavLink, NavLinkGroup } from './app-shell';

const linkState = { pending: false };
const route = { pathname: '/users/123' };

vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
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
  route.pathname = '/users/123';
});

const SECTIONS: readonly NavLinkGroup[] = [
  { label: 'Overview', links: [{ href: '/', label: 'Dashboard' }] },
  {
    label: 'Inventory',
    links: [
      { href: '/assets', label: 'Assets' },
      { href: '/warranty', label: 'Warranty and AMC' },
    ],
  },
  {
    label: 'Administration',
    links: [
      { href: '/users', label: 'Users' },
      { href: '/asset-categories', label: 'Asset categories' },
    ],
  },
];

function renderShell(
  sections: readonly NavLinkGroup[] = SECTIONS,
  accountLinks: readonly NavLink[] = [{ href: '/profile', label: 'My profile' }],
) {
  return render(
    <AppShell
      appName="IT Asset Register"
      appDetail="Northwind Synthetic Ltd"
      sections={sections}
      accountLinks={accountLinks}
      userLabel="Test User"
      userDetail="Super Admin"
      footer={<button type="button">Sign out</button>}
    >
      <p>Page body</p>
    </AppShell>,
  );
}

const mainNav = () => within(screen.getByRole('navigation', { name: 'Main' }));

describe('isCurrent', () => {
  it('matches a section and every page below it, but not a sibling with the same start', () => {
    expect(isCurrent('/assets', '/assets')).toBe(true);
    expect(isCurrent('/assets/123', '/assets')).toBe(true);
    expect(isCurrent('/assets/123/edit', '/assets')).toBe(true);
    expect(isCurrent('/asset-categories/9', '/assets')).toBe(false);
    expect(isCurrent('/assets-old', '/assets')).toBe(false);
  });

  it('matches the dashboard on its own page only', () => {
    expect(isCurrent('/', '/')).toBe(true);
    expect(isCurrent('/assets', '/')).toBe(false);
  });
});

describe('AppShell', () => {
  it('shows the detail line under the app name in the sidebar', () => {
    renderShell();
    const home = within(screen.getByRole('complementary', { name: 'Sidebar' })).getByRole('link', {
      name: /IT Asset Register/,
    });
    expect(within(home).getByText('Northwind Synthetic Ltd')).toBeTruthy();
  });

  it('shows each group under its label, as a named list', () => {
    renderShell();
    const inventory = mainNav().getByRole('list', { name: 'Inventory' });
    expect(
      within(inventory)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Assets', 'Warranty and AMC']);
    expect(mainNav().getByRole('list', { name: 'Overview' })).toBeTruthy();
    expect(mainNav().getByRole('list', { name: 'Administration' })).toBeTruthy();
    expect(mainNav().queryByRole('list', { name: 'Operations' })).toBeNull();
  });

  it('marks the section of the current page', () => {
    renderShell();
    expect(mainNav().getByRole('link', { name: 'Users' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      mainNav().getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current'),
    ).toBeNull();
  });

  it('marks the section of a nested record page, and not a look-alike sibling', () => {
    route.pathname = '/assets/123/edit';
    renderShell();
    expect(mainNav().getByRole('link', { name: 'Assets' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      mainNav().getByRole('link', { name: 'Asset categories' }).getAttribute('aria-current'),
    ).toBeNull();
    expect(mainNav().getAllByRole('link', { current: 'page' })).toHaveLength(1);
  });

  it('keeps the profile and sign-out in the account area, with the user named', () => {
    route.pathname = '/profile';
    renderShell();
    const account = within(screen.getByRole('navigation', { name: 'Account' }));
    expect(account.getByRole('link', { name: 'My profile' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(mainNav().queryByRole('link', { name: 'My profile' })).toBeNull();
    expect(screen.getByText('Test User')).toBeTruthy();
    expect(screen.getByText('Super Admin')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('leaves out the account links when there are none', () => {
    renderShell(SECTIONS, []);
    expect(screen.queryByRole('navigation', { name: 'Account' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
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
    const { rerender } = renderShell([
      {
        label: 'Overview',
        links: [
          { href: '/notifications', label: 'Notifications', badge: 3 },
          { href: '/users', label: 'Users', badge: 0 },
        ],
      },
    ]);
    expect(mainNav().getByRole('link', { name: 'Notifications (3 unread)' })).toBeTruthy();
    expect(mainNav().getByRole('link', { name: 'Users' })).toBeTruthy();

    rerender(
      <AppShell
        appName="IT Asset Register"
        appDetail="Northwind Synthetic Ltd"
        sections={[
          {
            label: 'Overview',
            links: [{ href: '/notifications', label: 'Notifications', badge: 150 }],
          },
        ]}
        accountLinks={[]}
        userLabel="Test User"
        userDetail="Employee"
        footer={null}
      >
        <p>Page body</p>
      </AppShell>,
    );
    expect(mainNav().getByRole('link', { name: 'Notifications (over 99 unread)' })).toBeTruthy();
    expect(screen.getByText('99+')).toBeTruthy();
  });

  it('offers a skip link to the main content', () => {
    renderShell();
    expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe(
      '#main',
    );
    expect(screen.getByText('Page body')).toBeTruthy();
  });
});

describe('AppShell on small screens', () => {
  const menuButton = () => screen.getByRole('button', { name: 'Menu' });
  const main = () => screen.getByRole('main', { hidden: true });

  it('opens the panel from the Menu button, moves focus into it and blocks the page behind', () => {
    renderShell();
    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    const panel = document.getElementById(menuButton().getAttribute('aria-controls') ?? '');
    expect(panel?.getAttribute('aria-label')).toBe('Sidebar');
    expect(main().hasAttribute('inert')).toBe(false);

    fireEvent.click(menuButton());

    expect(menuButton().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close menu');
    expect(main().hasAttribute('inert')).toBe(true);
  });

  it('closes on Escape and gives focus back to the Menu button', () => {
    renderShell();
    fireEvent.click(menuButton());

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(menuButton());
    expect(main().hasAttribute('inert')).toBe(false);
  });

  it('closes from the Close button, and ignores other keys', () => {
    renderShell();
    fireEvent.click(menuButton());
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(menuButton().getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Close menu' }));

    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(menuButton());
  });

  it('closes when a link is chosen', () => {
    renderShell();
    fireEvent.click(menuButton());

    fireEvent.click(mainNav().getByRole('link', { name: 'Assets' }));

    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when the page changes while it is open', () => {
    const { rerender } = renderShell();
    fireEvent.click(menuButton());

    route.pathname = '/assets';
    rerender(
      <AppShell
        appName="IT Asset Register"
        appDetail="Northwind Synthetic Ltd"
        sections={SECTIONS}
        accountLinks={[]}
        userLabel="Test User"
        userDetail="Super Admin"
        footer={null}
      >
        <p>Page body</p>
      </AppShell>,
    );

    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when the screen grows wide enough to show the sidebar', () => {
    let notify: ((event: { matches: boolean }) => void) | undefined;
    const removeEventListener = vi.fn();
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
        notify = listener;
      },
      removeEventListener,
    }));
    try {
      renderShell();
      fireEvent.click(menuButton());
      act(() => {
        notify?.({ matches: false });
      });
      expect(menuButton().getAttribute('aria-expanded')).toBe('true');

      act(() => {
        notify?.({ matches: true });
      });

      expect(menuButton().getAttribute('aria-expanded')).toBe('false');
      expect(removeEventListener).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('theme button', () => {
  it('sits in the sidebar and in the top bar shown on small screens', () => {
    renderShell();

    const sidebar = within(screen.getByRole('complementary', { name: 'Sidebar' }));
    const topBar = within(screen.getByRole('banner'));
    expect(sidebar.getByRole('button', { name: 'Theme' })).toBeTruthy();
    expect(topBar.getByRole('button', { name: 'Theme' })).toBeTruthy();
  });
});
