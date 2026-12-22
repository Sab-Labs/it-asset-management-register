'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { AnimationEvent, ReactNode } from 'react';
import { cn } from './cn';
import { LOGO_CORE, LOGO_MARK_CENTRE, LOGO_RING, LOGO_WORDMARK } from './logo-paths';
import s from './splash-screen.module.css';

const SEEN_KEY = 'itam.splashSeen';

/**
 * cover: a still field, shown until the browser knows whether this tab has seen the splash.
 * playing: the animation. done: nothing is rendered.
 */
type Phase = 'cover' | 'playing' | 'done';

let isPlaying = false;
// Also kept in memory, so the splash still ends for good when the browser blocks storage.
let hasPlayed = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  for (const listener of listeners) listener();
}

function wasSeenInThisTab(): boolean {
  if (hasPlayed) return true;
  try {
    return window.sessionStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

function currentPhase(): Phase {
  if (isPlaying) return 'playing';
  return wasSeenInThisTab() ? 'done' : 'cover';
}

function serverPhase(): Phase {
  return 'cover';
}

function start(): void {
  if (currentPhase() !== 'cover') return;
  isPlaying = true;
  hasPlayed = true;
  try {
    window.sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage is blocked: the splash plays once per page load instead of once per tab.
  }
  notify();
}

function finish(): void {
  isPlaying = false;
  notify();
}

// The ring's own ellipse in logo units, drawn clockwise from either end of its long axis.
const HALF_ORBITS = ['M164 0A164 130 0 0 1 -164 0', 'M-164 0A164 130 0 0 1 164 0'];
const FULL_ORBITS = [
  'M164 0A164 130 0 1 1 -164 0A164 130 0 1 1 164 0',
  'M-164 0A164 130 0 1 1 164 0A164 130 0 1 1 -164 0',
];
const ORBIT_TILT = 'rotate(-36)';
// Four strokes on top of each other, long and thin to short and wide, read as a tapered trail.
const TRAILS = [s.trailFar, s.trailMid, s.trailNear, s.trailHead];
const TRACKS = [
  { rx: 344, ry: 273, className: s.trackNear },
  { rx: 574, ry: 455, className: s.trackMid },
  { rx: 886, ry: 702, className: s.trackFar },
];
const TO_MARK_CENTRE = `translate(${-LOGO_MARK_CENTRE.x} ${-LOGO_MARK_CENTRE.y})`;

/**
 * The three-second opening of the sign-in page, once per browser tab: light draws the logo's
 * ring, the wordmark slides out, then the ring opens onto the page. Any key or click skips it.
 * Decorative only: the page underneath is complete and is what assistive technology reads.
 */
export function SplashScreen(): ReactNode {
  const phase = useSyncExternalStore(subscribe, currentPhase, serverPhase);

  useEffect(start, []);

  useEffect(() => {
    if (phase !== 'playing') return;
    window.addEventListener('keydown', finish);
    window.addEventListener('pointerdown', finish);
    return () => {
      window.removeEventListener('keydown', finish);
      window.removeEventListener('pointerdown', finish);
    };
  }, [phase]);

  if (phase === 'done') return null;

  function onAnimationEnd(event: AnimationEvent<HTMLDivElement>): void {
    // The parts' animations bubble up here; only the splash's own one marks the end.
    if (event.target === event.currentTarget) finish();
  }

  return (
    <div
      aria-hidden="true"
      data-testid="splash-screen"
      data-phase={phase}
      onAnimationEnd={onAnimationEnd}
      className={cn(
        'fixed inset-0 z-50 overflow-hidden',
        s.splash,
        phase === 'playing' ? s.playing : s.cover,
      )}
    >
      {phase === 'playing' ? <SplashArtwork /> : null}
    </div>
  );
}

function SplashArtwork(): ReactNode {
  return (
    <>
      <svg className="absolute inset-0 size-full">
        <defs>
          <mask id="splash-iris" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <rect width="100%" height="100%" fill="white" />
            <g className={s.atMark}>
              <ellipse className={s.iris} fill="black" />
            </g>
          </mask>
          <radialGradient id="splash-glow">
            <stop offset="0" className={s.glowCentre} />
            <stop offset="0.3" className={s.glowInner} />
            <stop offset="0.65" className={s.glowOuter} />
            <stop offset="1" className={s.glowEdge} />
          </radialGradient>
        </defs>
        <g mask="url(#splash-iris)">
          <rect width="100%" height="100%" className={s.field} />
          <circle cx="50%" cy="50%" className={s.glow} fill="url(#splash-glow)" />
        </g>
      </svg>

      <svg className={s.lockup} viewBox="0 0 1374 303.2">
        <defs>
          <clipPath id="splash-ring">
            <path transform={TO_MARK_CENTRE} d={LOGO_RING} />
          </clipPath>
        </defs>

        <g transform="translate(162.7 151.6)">
          <g className={s.slide}>
            <g className={s.textOut}>
              <g transform={ORBIT_TILT}>
                {TRACKS.map(({ rx, ry, className }) => (
                  <ellipse key={rx} className={cn(s.track, className)} rx={rx} ry={ry} />
                ))}
                <ellipse className={s.pulse} rx="164" ry="130" />
              </g>
            </g>
          </g>
        </g>

        <g className={s.textOut}>
          <g className={s.slide}>
            <g className={s.word}>
              <path transform="translate(-152.7 -317.3)" fillRule="evenodd" d={LOGO_WORDMARK} />
            </g>
            <g className={s.line}>
              <text x="373" y="292" textLength="1000" lengthAdjust="spacing">
                IT ASSET MANAGEMENT
              </text>
            </g>
          </g>
        </g>

        <g transform="translate(162.7 151.6)">
          <g className={s.slide}>
            <g className={s.ringOut}>
              <g className={s.tilt}>
                <g className={s.orbit}>
                  {/* A wide stroke clipped to the ring; a mask would be redrawn on every frame. */}
                  <g clipPath="url(#splash-ring)">
                    <g transform={ORBIT_TILT}>
                      {HALF_ORBITS.map((d) => (
                        <path key={d} className={s.paint} pathLength="50" d={d} />
                      ))}
                    </g>
                  </g>
                  <g transform={ORBIT_TILT}>
                    {TRAILS.map((trail) =>
                      FULL_ORBITS.map((d) => (
                        <g key={`${trail} ${d}`} className={trail}>
                          <path className={s.trail} pathLength="100" d={d} />
                        </g>
                      )),
                    )}
                  </g>
                </g>
                <g className={s.coreOut}>
                  <g className={s.core}>
                    <path transform={TO_MARK_CENTRE} d={LOGO_CORE} />
                  </g>
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    </>
  );
}
