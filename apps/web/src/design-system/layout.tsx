import type { ReactNode } from 'react';
import { cn } from './cn';
import { BrandMark, Icon } from './icons';
import { ThemeSwitcher } from './theme-switcher';

type Gap = 'sm' | 'md' | 'lg';

const GAPS: Record<Gap, string> = { sm: 'gap-2', md: 'gap-4', lg: 'gap-6' };

interface ContainerProps {
  readonly children: ReactNode;
  readonly gap?: Gap;
}

export function Stack({ children, gap = 'md' }: ContainerProps): ReactNode {
  return <div className={cn('flex min-w-0 flex-col', GAPS[gap])}>{children}</div>;
}

export function Inline({ children, gap = 'sm' }: ContainerProps): ReactNode {
  return <div className={cn('flex flex-wrap items-center', GAPS[gap])}>{children}</div>;
}

/** Two columns on wide screens, one on narrow ones. */
export function Columns({
  children,
  gap = 'lg',
  alignTop = false,
}: ContainerProps & {
  /** Let each column keep its own height instead of matching the taller one. */
  readonly alignTop?: boolean;
}): ReactNode {
  return (
    <div className={cn('grid grid-cols-1 lg:grid-cols-2', GAPS[gap], alignTop && 'items-start')}>
      {children}
    </div>
  );
}

/** Up to three columns on very wide screens, for a set of small cards. */
export function CardGrid({ children, gap = 'lg' }: ContainerProps): ReactNode {
  return (
    <div className={cn('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3', GAPS[gap])}>
      {children}
    </div>
  );
}

/**
 * A record page: the record itself in a wide main column (`RecordMain`), and its actions in a
 * narrower rail beside it on wide screens and below it on narrow ones (`RecordAside`).
 */
export function RecordLayout({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      {children}
    </div>
  );
}

export function RecordMain({ children }: { readonly children: ReactNode }): ReactNode {
  return <div className="flex min-w-0 flex-col gap-6">{children}</div>;
}

export function RecordAside({ children }: { readonly children: ReactNode }): ReactNode {
  return <div className="flex min-w-0 flex-col gap-6 print:hidden">{children}</div>;
}

export interface SectionProps {
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
}

/** A titled group of cards within a page, such as the breakdowns on the dashboard. */
export function Section({ title, description, children }: SectionProps): ReactNode {
  const id = `section-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex items-baseline gap-3">
        <h2 id={id} className="text-foreground text-base font-semibold tracking-tight">
          {title}
        </h2>
        {description === undefined ? null : (
          <p className="text-muted-foreground text-sm">{description}</p>
        )}
        <span aria-hidden="true" className="bg-border h-px flex-1 self-center" />
      </div>
      {children}
    </section>
  );
}

export interface PageHeaderProps {
  readonly title: string;
  readonly description?: string;
  readonly actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps): ReactNode {
  return (
    <header className="border-border flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b pb-6">
      <div className="min-w-0">
        <h1 className="text-foreground text-[1.625rem] leading-tight font-semibold tracking-[-0.02em]">
          {title}
        </h1>
        {description === undefined ? null : (
          <p className="text-muted-foreground mt-1.5 max-w-3xl text-sm leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>
      )}
    </header>
  );
}

export interface CardProps {
  readonly title?: string;
  readonly description?: string;
  /**
   * Starts closed behind its title, for forms that are not the page's main task. The contents
   * stay in the page, so search and assistive technology still find them once opened.
   */
  readonly collapsible?: boolean;
  readonly defaultOpen?: boolean;
  readonly children: ReactNode;
}

const CARD = 'min-w-0 rounded-xl border border-border bg-card shadow-panel';

function CardTitle({
  title,
  description,
}: {
  readonly title: string | undefined;
  readonly description: string | undefined;
}): ReactNode {
  return (
    <div className="min-w-0">
      {title === undefined ? null : (
        <h2 className="text-foreground text-[0.9375rem] leading-snug font-semibold tracking-tight">
          {title}
        </h2>
      )}
      {description === undefined ? null : (
        <p className="text-muted-foreground mt-1 text-sm leading-relaxed">{description}</p>
      )}
    </div>
  );
}

export function Card({
  title,
  description,
  collapsible = false,
  defaultOpen = false,
  children,
}: CardProps): ReactNode {
  const hasHeader = title !== undefined || description !== undefined;
  if (collapsible && hasHeader) {
    return (
      <details open={defaultOpen || undefined} className={cn(CARD, 'group')}>
        <summary
          className={cn(
            'flex cursor-pointer list-none items-start justify-between gap-4 rounded-xl px-5 py-4',
            'hover:bg-muted/40 focus-visible:ring-ring/45 outline-none select-none focus-visible:ring-[3px]',
            '[&::-webkit-details-marker]:hidden',
          )}
        >
          <CardTitle title={title} description={description} />
          <span className="border-border text-muted-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border transition-transform duration-200 group-open:rotate-180">
            <Icon name="chevronDown" size="sm" />
          </span>
        </summary>
        <div className="border-border border-t px-5 pt-5 pb-5">{children}</div>
      </details>
    );
  }
  return (
    <section className={CARD}>
      {hasHeader ? (
        <div className="px-5 pt-5">
          <CardTitle title={title} description={description} />
        </div>
      ) : null}
      <div className={hasHeader ? 'px-5 pt-4 pb-5' : 'p-5'}>{children}</div>
    </section>
  );
}

/** A quiet show-and-hide toggle for secondary content, such as a detailed table. */
export function Disclosure({
  summary,
  children,
}: {
  readonly summary: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <details className="group">
      <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/45 inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-xs font-medium outline-none focus-visible:ring-[3px] [&::-webkit-details-marker]:hidden">
        <span className="transition-transform group-open:rotate-90">
          <Icon name="chevronRight" size="sm" />
        </span>
        {summary}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

export function Text({
  children,
  muted = false,
}: {
  readonly children: ReactNode;
  readonly muted?: boolean;
}): ReactNode {
  return (
    <p
      className={cn('text-sm leading-relaxed', muted ? 'text-muted-foreground' : 'text-foreground')}
    >
      {children}
    </p>
  );
}

export interface DetailItem {
  readonly label: string;
  readonly value: ReactNode;
}

/** Label and value pairs, such as the fields of a record. */
export function DetailList({ items }: { readonly items: readonly DetailItem[] }): ReactNode {
  return (
    // Columns follow the space the list is given, so it reads well in a page or in a side rail.
    <div className="@container">
      <dl className="grid grid-cols-1 gap-x-8 gap-y-4 @md:grid-cols-2 @3xl:grid-cols-3">
        {items.map((item) => (
          <div key={item.label} className="border-border/70 min-w-0 border-b pb-3">
            <dt className="text-muted-foreground text-xs font-medium">{item.label}</dt>
            <dd className="text-foreground mt-1 text-sm font-medium break-words">{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The brand field behind the sign-in card: the splash screen's glow and orbit lines, at rest. */
function BrandBackdrop(): ReactNode {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      <div className="absolute inset-0 bg-[radial-gradient(circle_62vmax_at_center,var(--color-brand-glow),color-mix(in_srgb,var(--color-brand-glow)_72%,transparent)_30%,color-mix(in_srgb,var(--color-brand-glow)_22%,transparent)_65%,transparent)]" />
      {['w-[46rem]', 'w-[70rem]', 'w-[100rem]'].map((width) => (
        <div
          key={width}
          className={cn(
            'border-brand-light/20 absolute top-1/2 left-1/2 aspect-[164/130] rounded-[50%] border',
            '-translate-x-1/2 -translate-y-1/2 -rotate-36',
            width,
          )}
        />
      ))}
    </div>
  );
}

/** A faint grid that fades out from the centre, under a soft accent glow. */
function PlainBackdrop(): ReactNode {
  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-0 -z-10 opacity-70',
          'bg-[linear-gradient(to_right,var(--color-border)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-border)_1px,transparent_1px)]',
          '[mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_65%)] bg-[size:44px_44px]',
        )}
      />
      <div
        aria-hidden="true"
        className="bg-accent/10 pointer-events-none absolute top-[-12rem] left-1/2 -z-10 h-[28rem] w-[44rem] -translate-x-1/2 rounded-full blur-3xl"
      />
    </>
  );
}

/** A centred panel for sign-in and similar single-purpose screens. */
export function CenteredPanel({
  children,
  logoUrl,
  tone = 'plain',
}: {
  readonly children: ReactNode;
  /** The organization's logo; the product mark is shown without one. */
  readonly logoUrl?: string | undefined;
  /** brand: the YakkaServices field, for the sign-in page. */
  readonly tone?: 'plain' | 'brand';
}): ReactNode {
  const isBrand = tone === 'brand';
  return (
    <main
      data-tone={tone}
      className={cn(
        'relative isolate flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12',
        isBrand ? 'bg-brand' : 'bg-canvas',
      )}
    >
      {isBrand ? <BrandBackdrop /> : <PlainBackdrop />}
      <div className="absolute top-4 right-4 z-10">
        <ThemeSwitcher />
      </div>
      <div className="flex w-full max-w-[25rem] flex-col items-center">
        <div className="mb-6 flex items-center gap-3">
          <BrandMark size="lg" logoUrl={logoUrl} />
        </div>
        <div className="border-border bg-card shadow-overlay w-full rounded-2xl border p-8">
          {children}
        </div>
        <p
          className={cn(
            'mt-6 flex items-center gap-1.5 text-xs',
            isBrand ? 'text-white/85' : 'text-muted-foreground',
          )}
        >
          <Icon name="lock" size="sm" />
          Authorized users only · sign-ins are audited
        </p>
      </div>
    </main>
  );
}

export function Heading({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <h1 className="text-foreground text-xl leading-tight font-semibold tracking-[-0.015em]">
      {children}
    </h1>
  );
}
