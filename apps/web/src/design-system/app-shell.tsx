'use client';

import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface NavLink {
  readonly href: string;
  readonly label: string;
}

export interface AppShellProps {
  readonly appName: string;
  readonly links: readonly NavLink[];
  readonly userLabel: string;
  readonly userDetail: string;
  /** Rendered at the bottom of the sidebar, such as the sign-out button. */
  readonly footer: ReactNode;
  readonly children: ReactNode;
}

function isCurrent(pathname: string, href: string): boolean {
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
    <span role="status" className="ml-2 inline-flex items-center">
      <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-blue-600" />
      <span className="sr-only">Loading</span>
    </span>
  );
}

export function AppShell({
  appName,
  links,
  userLabel,
  userDetail,
  footer,
  children,
}: AppShellProps): ReactNode {
  const pathname = usePathname();
  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <aside className="border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:flex-col lg:border-r lg:border-b-0">
        <div className="px-5 py-4">
          <Link href="/" className="text-base font-semibold text-slate-900">
            {appName}
          </Link>
        </div>
        <nav
          aria-label="Main"
          className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-visible"
        >
          {links.map((link) => {
            const current = isCurrent(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap',
                  current ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                {link.label}
                <PendingMark />
              </Link>
            );
          })}
        </nav>
        <div className="hidden border-t border-slate-200 px-5 py-4 lg:block">
          <p className="truncate text-sm font-medium text-slate-900">{userLabel}</p>
          <p className="truncate text-xs text-slate-500">{userDetail}</p>
          <div className="mt-3">{footer}</div>
        </div>
      </aside>
      <main id="main" className="flex-1 px-4 py-6 lg:px-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-6">{children}</div>
        <div className="mt-8 border-t border-slate-200 pt-4 lg:hidden">{footer}</div>
      </main>
    </div>
  );
}
