import type { ReactNode } from 'react';
import { cn } from './cn';
import { Icon } from './icons';
import type { IconName } from './icons';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const BADGE_TONES: Record<Tone, string> = {
  neutral: 'bg-muted text-foreground/75 ring-border',
  success: 'bg-success-soft text-success-foreground ring-success/20',
  warning: 'bg-warning-soft text-warning-foreground ring-warning/20',
  danger: 'bg-danger-soft text-danger-foreground ring-danger/20',
  info: 'bg-accent-soft text-accent-strong ring-accent/20',
};

const BADGE_DOTS: Record<Tone, string> = {
  neutral: 'bg-subtle-foreground',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-accent',
};

/** A status label: always text, with a coloured dot that repeats, never replaces, the meaning. */
export function Badge({
  tone = 'neutral',
  children,
}: {
  readonly tone?: Tone;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap',
        'ring-1 ring-inset',
        BADGE_TONES[tone],
      )}
    >
      <span aria-hidden="true" className={cn('size-1.5 rounded-full', BADGE_DOTS[tone])} />
      {children}
    </span>
  );
}

const ALERT_TONES: Record<Tone, string> = {
  neutral: 'border-border bg-muted/60 text-foreground',
  success: 'border-success/25 bg-success-soft/70 text-foreground',
  warning: 'border-warning/25 bg-warning-soft/70 text-foreground',
  danger: 'border-danger/25 bg-danger-soft/70 text-foreground',
  info: 'border-accent/20 bg-accent-soft/70 text-foreground',
};

const ALERT_ICON_TONES: Record<Tone, string> = {
  neutral: 'text-muted-foreground',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-accent',
};

const ALERT_ICONS: Record<Tone, IconName> = {
  neutral: 'info',
  success: 'check',
  warning: 'warning',
  danger: 'error',
  info: 'info',
};

export interface AlertProps {
  readonly tone?: Tone;
  readonly title?: string;
  readonly children?: ReactNode;
}

/** A message in the page flow. Errors and warnings are announced immediately. */
export function Alert({ tone = 'info', title, children }: AlertProps): ReactNode {
  const isUrgent = tone === 'danger' || tone === 'warning';
  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      className={cn(
        'flex gap-3 rounded-xl border px-4 py-3.5 text-sm leading-relaxed',
        ALERT_TONES[tone],
      )}
    >
      <span className={cn('mt-0.5', ALERT_ICON_TONES[tone])}>
        <Icon name={ALERT_ICONS[tone]} />
      </span>
      <div className="min-w-0 flex-1">
        {title === undefined ? null : <p className="font-semibold">{title}</p>}
        {children === undefined ? null : (
          <div className={cn('text-foreground/80', title === undefined ? '' : 'mt-0.5')}>
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps): ReactNode {
  return (
    <div className="border-input bg-muted/30 flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center">
      <span className="bg-background text-muted-foreground shadow-panel flex size-11 items-center justify-center rounded-xl">
        <Icon name="inbox" size="lg" />
      </span>
      <p className="text-foreground mt-4 text-sm font-semibold">{title}</p>
      {description === undefined ? null : (
        <p className="text-muted-foreground mt-1 max-w-sm text-sm">{description}</p>
      )}
      {action === undefined ? null : <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/** Placeholder rows shown while a page streams in. */
export function LoadingBlock({ label = 'Loading' }: { readonly label?: string }): ReactNode {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-2.5">
      <span className="sr-only">{label}</span>
      <div className="animate-shimmer bg-muted h-8 w-1/3 rounded-lg" />
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="animate-shimmer bg-muted h-11 rounded-lg" />
      ))}
    </div>
  );
}
