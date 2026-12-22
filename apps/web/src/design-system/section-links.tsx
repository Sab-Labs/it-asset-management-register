import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface SectionLink {
  readonly href: string;
  readonly label: string;
  readonly isCurrent: boolean;
}

export interface SectionLinksProps {
  /** Names the group for assistive technology. */
  readonly label: string;
  readonly links: readonly SectionLink[];
}

/** Links between the sections of one page, shown as tabs. Each section has its own address. */
export function SectionLinks({ label, links }: SectionLinksProps): ReactNode {
  return (
    <nav aria-label={label} className="border-border flex gap-1 overflow-x-auto border-b">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={link.isCurrent ? 'page' : undefined}
          className={cn(
            'rounded-t-md border-b-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
            'focus-visible:ring-ring/45 outline-none focus-visible:ring-[3px] focus-visible:ring-inset',
            link.isCurrent
              ? 'border-accent text-foreground'
              : 'text-muted-foreground hover:text-foreground border-transparent',
          )}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
