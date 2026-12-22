'use client';

import { useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button } from './button';
import type { ButtonVariant } from './button';
import { cn } from './cn';
import { Icon } from './icons';

export interface ConfirmDialogProps {
  /** Text of the button that opens the dialog. */
  readonly triggerLabel: string;
  readonly triggerVariant?: ButtonVariant;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly confirmVariant?: ButtonVariant;
  readonly isBusy?: boolean;
  readonly onConfirm: () => void;
}

/** Asks before a consequential action. Built on the native dialog element. */
export function ConfirmDialog({
  triggerLabel,
  triggerVariant = 'secondary',
  title,
  description,
  confirmLabel,
  confirmVariant = 'danger',
  isBusy = false,
  onConfirm,
}: ConfirmDialogProps): ReactNode {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const isDestructive = confirmVariant === 'danger';
  return (
    <>
      <Button variant={triggerVariant} isBusy={isBusy} onClick={() => dialog.current?.showModal()}>
        {triggerLabel}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className={cn(
          'bg-card text-foreground shadow-overlay m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-0 p-0',
          'open:animate-dialog-in backdrop:bg-[oklch(0.2_0.01_264/0.45)] backdrop:backdrop-blur-[2px]',
        )}
      >
        <div className="flex gap-4 p-6">
          <span
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-full',
              isDestructive ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent',
            )}
          >
            <Icon name={isDestructive ? 'warning' : 'info'} size="lg" />
          </span>
          <div className="min-w-0 pt-1">
            <h2 id={titleId} className="text-foreground text-base font-semibold tracking-tight">
              {title}
            </h2>
            <p id={descriptionId} className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
              {description}
            </p>
          </div>
        </div>
        <div className="border-border bg-muted/40 flex flex-col-reverse gap-2 rounded-b-2xl border-t px-6 py-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => dialog.current?.close()}>
            Cancel
          </Button>
          <Button
            variant={confirmVariant}
            onClick={() => {
              dialog.current?.close();
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </dialog>
    </>
  );
}
