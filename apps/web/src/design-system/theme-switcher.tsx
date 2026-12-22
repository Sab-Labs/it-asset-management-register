'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { cn } from './cn';
import { Icon } from './icons';
import type { IconName } from './icons';
import { applyThemePreference, currentThemePreference, followOtherTabs } from './theme';
import type { ThemePreference } from './theme';

const OPTIONS: readonly {
  readonly preference: ThemePreference;
  readonly label: string;
  readonly icon: IconName;
  /** Shows this option's icon on the button while it is the choice; see ThemeSwitcher. */
  readonly whenCurrent: string;
}[] = [
  {
    preference: 'light',
    label: 'Light',
    icon: 'sun',
    // Light is also what a page without data-theme shows.
    whenCurrent: 'in-data-[theme=dark]:hidden',
  },
  {
    preference: 'dark',
    label: 'Dark',
    icon: 'moon',
    whenCurrent: 'hidden in-data-[theme=dark]:block',
  },
];

const FOCUS = 'outline-none focus-visible:ring-ring/45 focus-visible:ring-[3px]';

/**
 * A button that opens the choice of Light or Dark. Its icon is picked by CSS from the
 * html element's data-theme, so it is right in the server's first paint, before any script runs.
 */
export function ThemeSwitcher(): ReactNode {
  const panelId = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // The choice as it was when the panel opened; null while it is closed.
  const [current, setCurrent] = useState<ThemePreference | null>(null);
  const isOpen = current !== null;

  useEffect(
    () =>
      followOtherTabs((preference) => {
        // An open menu moves its tick; a closed one stays closed.
        setCurrent((shown) => (shown === null ? null : preference));
      }),
    [],
  );

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && container.current?.contains(event.target) === true) {
        return;
      }
      setCurrent(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isOpen]);

  function close(): void {
    setCurrent(null);
    trigger.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !isOpen) return;
    event.stopPropagation();
    close();
  }

  function onBlur(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (next !== null && !event.currentTarget.contains(next)) setCurrent(null);
  }

  return (
    <div
      ref={container}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className="relative shrink-0 print:hidden"
    >
      <button
        ref={trigger}
        type="button"
        aria-label="Theme"
        title="Theme"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        onClick={() => {
          setCurrent(isOpen ? null : currentThemePreference());
        }}
        className={cn(
          'border-input bg-background text-foreground hover:bg-muted flex size-9 cursor-pointer items-center justify-center rounded-lg border shadow-xs',
          FOCUS,
        )}
      >
        {OPTIONS.map(({ preference, icon, whenCurrent }) => (
          <span key={preference} className={whenCurrent}>
            <Icon name={icon} />
          </span>
        ))}
      </button>
      {isOpen ? (
        <div
          id={panelId}
          role="group"
          aria-label="Theme"
          className="bg-card shadow-overlay absolute top-full right-0 z-40 mt-2 flex w-40 flex-col gap-px rounded-xl p-1.5"
        >
          {OPTIONS.map(({ preference, label, icon }) => (
            <button
              key={preference}
              type="button"
              aria-pressed={preference === current}
              onClick={() => {
                applyThemePreference(preference);
                close();
              }}
              className={cn(
                'text-foreground hover:bg-muted flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm',
                preference === current && 'bg-muted font-medium',
                FOCUS,
              )}
            >
              <Icon name={icon} />
              {label}
              {preference === current ? (
                <span className="text-accent ml-auto">
                  <Icon name="check" />
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
