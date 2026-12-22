'use client';

import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { BrandMark, Icon } from './icons';
import { ThemeSwitcher } from './theme-switcher';
import type { IconName } from './icons';

export interface NavLink {
  readonly href: string;
  readonly label: string;
  /** A count shown beside the label, such as unread notifications; hidden when zero. */
  readonly badge?: number;
  /** A decorative icon before the label. */
  readonly icon?: IconName;
}

export interface NavLinkGroup {
  readonly label: string;
  readonly links: readonly NavLink[];
}

export interface AppShellProps {
  readonly appName: string;
  /** A short line under the app name in the sidebar, such as the organization's name. */
  readonly appDetail: string;
  /** The organization's logo beside the app name; the product mark is shown without one. */
  readonly logoUrl?: string | undefined;
  /** The sidebar's groups, in order. Leave out groups with no links. */
  readonly sections: readonly NavLinkGroup[];
  /** Links beside the account's name, such as the profile. */
  readonly accountLinks: readonly NavLink[];
  readonly userLabel: string;
  readonly userDetail: string;
  /** Rendered in the account area, such as the sign-out button. */
  readonly footer: ReactNode;
  readonly children: ReactNode;
}

/** The sidebar is always shown from this width; below it, it opens as a panel. */
const WIDE_SCREEN = '(min-width: 64rem)';

const FOCUS = 'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/45';

/** A section is current on its own page and on every page below it, such as a record. */
export function isCurrent(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Shown inside a navigation link while the page it opens is loading. The app has no shared
 * loading.tsx, so that pages can still answer 404 before anything is streamed.
 */
function PendingMark(): ReactNode {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span role="status" className="ml-auto inline-flex items-center">
      <span aria-hidden="true" className="bg-accent size-1.5 animate-pulse rounded-full" />
      <span className="sr-only">Loading</span>
    </span>
  );
}

function badgeText(count: number): string {
  return count > 99 ? '99+' : String(count);
}

function SidebarLink({
  link,
  current,
  onNavigate,
}: {
  readonly link: NavLink;
  readonly current: boolean;
  readonly onNavigate: () => void;
}): ReactNode {
  const hasBadge = link.badge !== undefined && link.badge > 0;
  return (
    <Link
      href={link.href}
      onClick={onNavigate}
      aria-current={current ? 'page' : undefined}
      // The visible count is hidden from screen readers; the name carries it instead.
      aria-label={
        hasBadge && link.badge !== undefined
          ? `${link.label} (${link.badge > 99 ? 'over 99' : String(link.badge)} unread)`
          : undefined
      }
      className={cn(
        'group relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors',
        FOCUS,
        current
          ? 'bg-background text-foreground shadow-panel font-medium'
          : 'text-foreground/70 hover:bg-foreground/[0.045] hover:text-foreground',
      )}
    >
      {link.icon === undefined ? null : (
        <span
          className={cn(
            'transition-colors',
            current ? 'text-accent' : 'text-muted-foreground group-hover:text-foreground/80',
          )}
        >
          <Icon name={link.icon} />
        </span>
      )}
      <span className="truncate">{link.label}</span>
      {hasBadge && link.badge !== undefined ? (
        <span
          aria-hidden="true"
          className="bg-accent text-accent-foreground ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums"
        >
          {badgeText(link.badge)}
        </span>
      ) : null}
      <PendingMark />
    </Link>
  );
}

function Initials({ name }: { readonly name: string }): ReactNode {
  const initials = name
    .split(/[\s@._-]+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
  return (
    <span
      aria-hidden="true"
      className="ring-background flex size-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(140deg,oklch(0.62_0.1_189),oklch(0.42_0.08_215))] text-xs font-semibold tracking-wide text-white ring-2"
    >
      {initials}
    </span>
  );
}

export function AppShell({
  appName,
  appDetail,
  logoUrl,
  sections,
  accountLinks,
  userLabel,
  userDetail,
  footer,
  children,
}: AppShellProps): ReactNode {
  const pathname = usePathname();
  const panelId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // The panel belongs to the page it was opened on, so moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const menuOpen = openOn === pathname;

  function closeMenu(): void {
    setOpenOn(null);
    menuButton.current?.focus();
  }

  useEffect(() => {
    if (!menuOpen) return undefined;
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpenOn(null);
        menuButton.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    // Growing to a wide screen shows the sidebar anyway; drop the panel so the page is usable.
    const wide = typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_SCREEN) : null;
    const onWide = (event: MediaQueryListEvent): void => {
      if (event.matches) setOpenOn(null);
    };
    wide?.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      wide?.removeEventListener('change', onWide);
    };
  }, [menuOpen]);

  const closeOnNavigate = (): void => {
    setOpenOn(null);
  };

  return (
    <div className="bg-canvas min-h-screen lg:flex print:block print:bg-white">
      <a
        href="#main"
        className="focus:bg-background focus:shadow-overlay sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:px-3 focus:py-2 focus:text-sm focus:font-medium"
      >
        Skip to content
      </a>
      <header className="border-border bg-background/85 sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b px-4 backdrop-blur-md lg:hidden print:hidden">
        <Link
          href="/"
          className={cn(
            'text-foreground flex items-center gap-2.5 rounded-lg text-sm font-semibold',
            FOCUS,
          )}
        >
          <BrandMark logoUrl={logoUrl} />
          {appName}
        </Link>
        <div className="flex items-center gap-2">
          <ThemeSwitcher />
          <button
            ref={menuButton}
            type="button"
            aria-expanded={menuOpen}
            aria-controls={panelId}
            onClick={() => {
              setOpenOn(pathname);
            }}
            className={cn(
              'border-input bg-background text-foreground hover:bg-muted inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium shadow-xs',
              FOCUS,
            )}
          >
            <Icon name="menu" />
            Menu
          </button>
        </div>
      </header>
      {menuOpen ? (
        <div
          aria-hidden="true"
          onClick={closeMenu}
          className="fixed inset-0 z-40 bg-[oklch(0.2_0.01_264/0.4)] backdrop-blur-[2px] lg:hidden"
        />
      ) : null}
      <aside
        id={panelId}
        aria-label="Sidebar"
        className={cn(
          'bg-canvas shadow-overlay fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] flex-col',
          'lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-screen lg:w-64 lg:max-w-none lg:shadow-none',
          menuOpen ? 'flex' : 'hidden',
          'print:hidden',
        )}
      >
        <div className="flex h-16 items-center justify-between gap-2 px-4">
          <Link
            href="/"
            onClick={closeOnNavigate}
            className={cn('flex min-w-0 items-center gap-3 rounded-lg', FOCUS)}
          >
            <BrandMark logoUrl={logoUrl} />
            <span className="min-w-0 leading-tight">
              <span className="text-foreground block truncate text-sm font-semibold tracking-tight">
                {appName}
              </span>
              <span className="text-muted-foreground block truncate text-xs">{appDetail}</span>
            </span>
          </Link>
          {/* On small screens the top bar has this button instead. */}
          <div className="hidden lg:block">
            <ThemeSwitcher />
          </div>
          <button
            ref={closeButton}
            type="button"
            onClick={closeMenu}
            aria-label="Close menu"
            className={cn(
              'text-muted-foreground hover:bg-foreground/5 hover:text-foreground flex size-8 items-center justify-center rounded-lg lg:hidden',
              FOCUS,
            )}
          >
            <Icon name="close" />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pt-1 pb-3">
          {sections.map((section) => {
            const headingId = `${panelId}-${section.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
            return (
              <div key={section.label} className="mt-4 first:mt-0">
                <p
                  id={headingId}
                  className="text-subtle-foreground px-2.5 pb-1 text-[0.6875rem] font-semibold tracking-[0.06em] uppercase"
                >
                  {section.label}
                </p>
                <ul aria-labelledby={headingId} className="flex flex-col gap-px">
                  {section.links.map((link) => (
                    <li key={link.href}>
                      <SidebarLink
                        link={link}
                        current={isCurrent(pathname, link.href)}
                        onNavigate={closeOnNavigate}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="p-3">
          <div className="border-border bg-background shadow-panel rounded-xl border p-2">
            <div className="flex items-center gap-3 px-1.5 py-1.5">
              <Initials name={userLabel} />
              <div className="min-w-0">
                <p className="text-foreground truncate text-sm font-semibold">{userLabel}</p>
                <p className="text-muted-foreground truncate text-xs">{userDetail}</p>
              </div>
            </div>
            <div className="border-border mt-1 flex flex-col gap-px border-t pt-1.5 [&_button]:h-8 [&_button]:w-full [&_button]:justify-start [&_button]:gap-2.5 [&_button]:px-2.5 [&_button]:font-normal">
              {accountLinks.length === 0 ? null : (
                <nav aria-label="Account">
                  <ul className="flex flex-col gap-px">
                    {accountLinks.map((link) => (
                      <li key={link.href}>
                        <SidebarLink
                          link={link}
                          current={isCurrent(pathname, link.href)}
                          onNavigate={closeOnNavigate}
                        />
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
              <div>{footer}</div>
            </div>
          </div>
        </div>
      </aside>
      {/* While the panel is open on a small screen, the page behind it cannot be reached. */}
      <main
        id="main"
        inert={menuOpen}
        className={cn(
          'bg-background min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8',
          'lg:shadow-panel lg:my-2 lg:mr-2 lg:min-h-[calc(100vh-1rem)] lg:rounded-2xl lg:px-10 lg:py-9',
          'print:m-0 print:p-0 print:shadow-none',
        )}
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-7">{children}</div>
      </main>
    </div>
  );
}
