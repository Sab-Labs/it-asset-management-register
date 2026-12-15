import type { ReactNode } from 'react';
import { cn } from './cn';

type Gap = 'sm' | 'md' | 'lg';

const GAPS: Record<Gap, string> = { sm: 'gap-2', md: 'gap-4', lg: 'gap-6' };

interface ContainerProps {
  readonly children: ReactNode;
  readonly gap?: Gap;
}

export function Stack({ children, gap = 'md' }: ContainerProps): ReactNode {
  return <div className={cn('flex flex-col', GAPS[gap])}>{children}</div>;
}

export function Inline({ children, gap = 'sm' }: ContainerProps): ReactNode {
  return <div className={cn('flex flex-wrap items-center', GAPS[gap])}>{children}</div>;
}

/** Two columns on wide screens, one on narrow ones. */
export function Columns({ children, gap = 'lg' }: ContainerProps): ReactNode {
  return <div className={cn('grid grid-cols-1 lg:grid-cols-2', GAPS[gap])}>{children}</div>;
}

export interface PageHeaderProps {
  readonly title: string;
  readonly description?: string;
  readonly actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps): ReactNode {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
        {description === undefined ? null : (
          <p className="mt-1 text-sm text-slate-600">{description}</p>
        )}
      </div>
      {actions === undefined ? null : <div className="flex gap-2 print:hidden">{actions}</div>}
    </header>
  );
}

export interface CardProps {
  readonly title?: string;
  readonly description?: string;
  readonly children: ReactNode;
}

export function Card({ title, description, children }: CardProps): ReactNode {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      {title === undefined ? null : (
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      )}
      {description === undefined ? null : (
        <p className="mt-1 text-sm text-slate-600">{description}</p>
      )}
      <div className={title === undefined && description === undefined ? '' : 'mt-4'}>
        {children}
      </div>
    </section>
  );
}

export function Text({
  children,
  muted = false,
}: {
  readonly children: ReactNode;
  readonly muted?: boolean;
}): ReactNode {
  return <p className={cn('text-sm', muted ? 'text-slate-500' : 'text-slate-800')}>{children}</p>;
}

export interface DetailItem {
  readonly label: string;
  readonly value: ReactNode;
}

/** Label and value pairs, such as the fields of a record. */
export function DetailList({ items }: { readonly items: readonly DetailItem[] }): ReactNode {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            {item.label}
          </dt>
          <dd className="mt-0.5 text-sm text-slate-900">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A centred panel for sign-in and similar single-purpose screens. */
export function CenteredPanel({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        {children}
      </div>
    </main>
  );
}

export function Heading({ children }: { readonly children: ReactNode }): ReactNode {
  return <h1 className="text-xl font-semibold text-slate-900">{children}</h1>;
}
