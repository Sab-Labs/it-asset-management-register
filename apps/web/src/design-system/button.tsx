import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';
import { Icon, Spinner } from './icons';
import type { IconName } from './icons';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const BASE =
  'relative inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 ' +
  'text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow] ' +
  'duration-150 outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/45 ' +
  'disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-primary-foreground shadow-raised hover:bg-primary-hover ' +
    'inset-shadow-[0_1px_0_0_rgb(255_255_255/0.08)]',
  secondary:
    'border border-input bg-background text-foreground shadow-xs hover:border-foreground/20 hover:bg-muted',
  danger:
    'bg-destructive text-white shadow-raised hover:bg-destructive-hover focus-visible:ring-destructive/35',
  ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
};

type NativeButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'style'>;

export interface ButtonProps extends NativeButtonProps {
  readonly variant?: ButtonVariant;
  readonly isBusy?: boolean;
  /** A decorative icon before the label. */
  readonly icon?: IconName;
}

export function Button({
  variant = 'primary',
  isBusy = false,
  icon,
  type = 'button',
  disabled,
  children,
  ...props
}: ButtonProps): ReactNode {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled === true || isBusy}
      aria-busy={isBusy || undefined}
      className={cn(BASE, VARIANTS[variant])}
    >
      {isBusy ? <Spinner /> : icon === undefined ? null : <Icon name={icon} />}
      {children}
    </button>
  );
}

export interface ButtonLinkProps {
  readonly href: string;
  readonly variant?: ButtonVariant;
  readonly icon?: IconName;
  readonly children: ReactNode;
}

export function ButtonLink({
  href,
  variant = 'secondary',
  icon,
  children,
}: ButtonLinkProps): ReactNode {
  return (
    <Link href={href} className={cn(BASE, VARIANTS[variant])}>
      {icon === undefined ? null : <Icon name={icon} />}
      {children}
    </Link>
  );
}

export interface TextLinkProps {
  readonly href: string;
  readonly children: ReactNode;
}

export function TextLink({ href, children }: TextLinkProps): ReactNode {
  return (
    <Link
      href={href}
      className={cn(
        'text-accent-strong decoration-accent/30 rounded-sm font-medium underline decoration-1',
        'hover:text-accent hover:decoration-accent underline-offset-[3px] transition-colors',
        'focus-visible:ring-ring/45 outline-none focus-visible:ring-[3px]',
      )}
    >
      {children}
    </Link>
  );
}

export interface DownloadLinkProps {
  readonly href: string;
  readonly variant?: ButtonVariant;
  /** A fuller accessible name, when the visible text repeats on every row. */
  readonly label?: string;
  readonly children: ReactNode;
}

/** A file download styled as a button: a plain anchor, so the browser fetches the file itself. */
export function DownloadLink({
  href,
  variant = 'secondary',
  label,
  children,
}: DownloadLinkProps): ReactNode {
  return (
    <a href={href} download aria-label={label} className={cn(BASE, VARIANTS[variant])}>
      <Icon name="download" />
      {children}
    </a>
  );
}
