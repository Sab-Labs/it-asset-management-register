import Image from 'next/image';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { LOGO_CORE, LOGO_RING } from './logo-paths';

/**
 * A small hand-drawn icon set on a 24 px grid with 1.75 px strokes, so the app needs no icon
 * library. Icons are decorative: they are always hidden from assistive technology and paired
 * with visible text or an accessible name.
 */
const PATHS = {
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="8" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
      <rect x="3.5" y="14.5" width="7" height="6" rx="1.5" />
    </>
  ),
  box: (
    <>
      <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
    </>
  ),
  laptop: (
    <>
      <rect x="4.5" y="5" width="15" height="10.5" rx="1.5" />
      <path d="M2.5 19h19" />
    </>
  ),
  bell: (
    <>
      <path d="M6 9.5a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4s2-1.5 2-6.5Z" />
      <path d="M10 19.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  chart: (
    <>
      <path d="M4 4v16h16" />
      <path d="M8.5 16v-4M12.5 16V8.5M16.5 16v-6" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.5 19 6v5.5c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6l7-2.5Z" />
      <path d="m9 12 2.2 2.2L15.5 10" />
    </>
  ),
  handoff: (
    <>
      <path d="M4 8h13l-3.5-3.5" />
      <path d="M20 16H7l3.5 3.5" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14 4.5 9.5 9 5" />
      <path d="M4.5 9.5H15a4.5 4.5 0 0 1 0 9h-4" />
    </>
  ),
  truck: (
    <>
      <path d="M3.5 6.5h10v9h-10z" />
      <path d="M13.5 9.5h3.5l3 3v3h-6.5" />
      <circle cx="7.5" cy="17.5" r="1.75" />
      <circle cx="16.5" cy="17.5" r="1.75" />
    </>
  ),
  wrench: (
    <path d="M14.5 4.2a4.8 4.8 0 0 0-5.8 6.3L3.9 15.3a1.9 1.9 0 0 0 2.7 2.7l4.8-4.8a4.8 4.8 0 0 0 6.3-5.8l-2.9 2.9-2.5-.4-.4-2.5 2.6-3.2Z" />
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" />
      <path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c1.9.7 3.1 2.6 3.5 5.2" />
    </>
  ),
  idCard: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="11" r="2.25" />
      <path d="M5.8 16.2c.5-1.6 1.7-2.4 3.2-2.4s2.7.8 3.2 2.4M14.5 10h4M14.5 13.5h3" />
    </>
  ),
  building: (
    <>
      <path d="M4.5 20.5v-15l8-2v17" />
      <path d="M12.5 8.5h7v12" />
      <path d="M3 20.5h18M7.5 8.5h2M7.5 12h2M7.5 15.5h2M15.5 12h1.5M15.5 15.5h1.5" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  tag: (
    <>
      <path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.6 6.6a1.5 1.5 0 0 1-2.1 0l-8.3-8.3Z" />
      <circle cx="8" cy="8" r="1.4" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  scroll: (
    <>
      <path d="M7 3.5h10.5a2 2 0 0 1 2 2V18a2.5 2.5 0 0 1-2.5 2.5H7" />
      <path d="M7 3.5A2.5 2.5 0 0 0 4.5 6v1.5h2.5M7 3.5v14.5a2.5 2.5 0 0 1-2.5 2.5h12.5" />
      <path d="M10.5 8.5h5.5M10.5 12h5.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4.5 20.5c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6" />
    </>
  ),
  logOut: (
    <>
      <path d="M14 4.5H6.5a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5H14" />
      <path d="M10.5 12H20M16.5 8.5 20 12l-3.5 3.5" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  chevronDown: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  chevronLeft: <path d="M14.5 6.5 9 12l5.5 5.5" />,
  chevronRight: <path d="M9.5 6.5 15 12l-5.5 5.5" />,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 7.8v.1" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.2 2.4 2.4 4.6-4.8" />
    </>
  ),
  warning: (
    <>
      <path d="M10.3 4.4a2 2 0 0 1 3.4 0l7 12.1a2 2 0 0 1-1.7 3H5a2 2 0 0 1-1.7-3l7-12.1Z" />
      <path d="M12 9.5v4M12 16.6v.1" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6" />
    </>
  ),
  inbox: (
    <>
      <path d="M3.5 13.5 6 5.5h12l2.5 8V18a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18v-4.5Z" />
      <path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M4.5 19.5h15" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  desktop: (
    <>
      <rect x="2.5" y="5" width="12" height="9" rx="1.5" />
      <path d="M8.5 14v4M5.5 18h6" />
      <rect x="17" y="4" width="4.5" height="14" rx="1" />
      <path d="M19.25 7.5v.01" />
    </>
  ),
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="1.5" />
      <path d="M12 16v4M8 20h8" />
    </>
  ),
  printer: (
    <>
      <path d="M7 8.5V3.5h10v5" />
      <rect x="3.5" y="8.5" width="17" height="8" rx="1.5" />
      <path d="M7 13.5h10v7H7zM17 11.25v.01" />
    </>
  ),
  server: (
    <>
      <rect x="4" y="3.5" width="16" height="7" rx="1.5" />
      <rect x="4" y="13.5" width="16" height="7" rx="1.5" />
      <path d="M7.5 7v.01M7.5 17v.01M12 7h4.5M12 17h4.5" />
    </>
  ),
  networkSwitch: (
    <>
      <rect x="2.5" y="8" width="19" height="8" rx="1.5" />
      <path d="M6 11v2M9 11v2M12 11v2M15 11v2M18.5 12v.01" />
    </>
  ),
  router: (
    <>
      <rect x="3.5" y="13" width="17" height="7" rx="1.5" />
      <path d="M7 16.5v.01M10 16.5v.01M16.5 13V9.5M13.5 7a4.25 4.25 0 0 1 6 0M11.5 4.5a7.1 7.1 0 0 1 10 0" />
    </>
  ),
  drive: (
    <>
      <ellipse cx="12" cy="6" rx="7.5" ry="2.75" />
      <path d="M4.5 6v12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75V6M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <path d="M11 18.5h2" />
    </>
  ),
  tablet: (
    <>
      <rect x="4.5" y="2.5" width="15" height="19" rx="2" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  battery: (
    <>
      <rect x="2.5" y="7" width="16.5" height="10" rx="1.5" />
      <path d="M21.5 10.5v3M11.5 9l-2.5 3.25h3.5L10 15.5" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  moon: <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />,
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="1.5" />
      <path d="M6 10v.01M9 10v.01M12 10v.01M15 10v.01M18 10v.01M8 14h8" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

const ICON_SIZES = { sm: 'size-3.5', md: 'size-4', lg: 'size-5', xl: 'size-16' } as const;

export function Icon({
  name,
  size = 'md',
}: {
  readonly name: IconName;
  readonly size?: keyof typeof ICON_SIZES;
}): ReactNode {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('shrink-0', ICON_SIZES[size])}
    >
      {PATHS[name]}
    </svg>
  );
}

/**
 * The organization's logo when one is set, otherwise the YakkaServices symbol on a brand tile.
 * Decorative either way, since the app or organization name always sits beside it.
 */
export function BrandMark({
  size = 'md',
  logoUrl,
}: {
  readonly size?: 'md' | 'lg';
  /** A same-origin logo address from the API; leave out for the product mark. */
  readonly logoUrl?: string | undefined;
}): ReactNode {
  if (logoUrl !== undefined) {
    const pixels = size === 'lg' ? 44 : 32;
    return (
      <span
        aria-hidden="true"
        data-testid="organization-logo"
        className={cn(
          'border-border flex shrink-0 items-center justify-center overflow-hidden border bg-white',
          size === 'lg' ? 'size-11 rounded-xl' : 'size-8 rounded-lg',
        )}
      >
        {/* Served by the API at its original size; there is nothing for the optimizer to do. */}
        <Image
          src={logoUrl}
          alt=""
          width={pixels}
          height={pixels}
          unoptimized
          className="size-full object-contain"
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'bg-brand shadow-raised flex shrink-0 items-center justify-center text-white ring-1 ring-white/15',
        size === 'lg' ? 'size-11 rounded-xl' : 'size-8 rounded-lg',
      )}
    >
      {/* A square of the artwork around the symbol, so it sits centred in the tile. */}
      <svg viewBox="150.4 303.9 330 330" fill="currentColor" className="size-[84%]">
        <path d={LOGO_RING} />
        <path d={LOGO_CORE} />
      </svg>
    </span>
  );
}

/** A small rotating ring shown inside a busy button. */
export function Spinner(): ReactNode {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-4 animate-spin">
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="2.5"
        className="opacity-20"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
