import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium ' +
  'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-blue-600 disabled:pointer-events-none disabled:opacity-50';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-blue-700 text-white hover:bg-blue-800',
  secondary: 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  ghost: 'text-slate-700 hover:bg-slate-100',
};

type NativeButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'style'>;

export interface ButtonProps extends NativeButtonProps {
  readonly variant?: ButtonVariant;
  readonly isBusy?: boolean;
}

export function Button({
  variant = 'primary',
  isBusy = false,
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
      {children}
    </button>
  );
}

export interface ButtonLinkProps {
  readonly href: string;
  readonly variant?: ButtonVariant;
  readonly children: ReactNode;
}

export function ButtonLink({ href, variant = 'secondary', children }: ButtonLinkProps): ReactNode {
  return (
    <Link href={href} className={cn(BASE, VARIANTS[variant])}>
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
    <Link href={href} className="font-medium text-blue-700 underline-offset-2 hover:underline">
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
      {children}
    </a>
  );
}
