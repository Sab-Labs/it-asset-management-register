import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SEEN_KEY = 'itam.splashSeen';

/** A fresh module is a fresh page load: only the tab's sessionStorage carries over. */
async function loadPage() {
  vi.resetModules();
  return (await import('./splash-screen')).SplashScreen;
}

/** jsdom has no AnimationEvent, so React listens there for the prefixed event name. */
function endAnimation(element: Element): void {
  fireEvent(element, new Event('webkitAnimationEnd', { bubbles: true }));
}

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SplashScreen', () => {
  it('plays on the first visit and remembers it for the tab', async () => {
    const SplashScreen = await loadPage();

    render(<SplashScreen />);

    expect(screen.getByTestId('splash-screen').dataset.phase).toBe('playing');
    expect(window.sessionStorage.getItem(SEEN_KEY)).toBe('1');
  });

  it('plays when React mounts it twice in development', async () => {
    const SplashScreen = await loadPage();

    render(
      <StrictMode>
        <SplashScreen />
      </StrictMode>,
    );

    expect(screen.getByTestId('splash-screen').dataset.phase).toBe('playing');
  });

  it('does not play again after a reload in the same tab', async () => {
    window.sessionStorage.setItem(SEEN_KEY, '1');
    const SplashScreen = await loadPage();

    render(<SplashScreen />);

    expect(screen.queryByTestId('splash-screen')).toBeNull();
  });

  it('does not play again when sign-out returns to the page without a reload', async () => {
    const SplashScreen = await loadPage();
    const first = render(<SplashScreen />);
    endAnimation(screen.getByTestId('splash-screen'));
    first.unmount();

    render(<SplashScreen />);

    expect(screen.queryByTestId('splash-screen')).toBeNull();
  });

  it('is removed when its own animation ends, not when one of its parts does', async () => {
    const SplashScreen = await loadPage();
    render(<SplashScreen />);
    const splash = screen.getByTestId('splash-screen');

    const part = splash.querySelector('path');
    if (part === null) throw new Error('the logo has no paths');
    endAnimation(part);
    expect(screen.queryByTestId('splash-screen')).not.toBeNull();

    endAnimation(splash);
    expect(screen.queryByTestId('splash-screen')).toBeNull();
  });

  it.each([
    ['a key press', () => fireEvent.keyDown(window, { key: 'Tab' })],
    ['a click', () => fireEvent.pointerDown(window)],
  ])('is skipped by %s', async (_name, act) => {
    const SplashScreen = await loadPage();
    render(<SplashScreen />);

    act();

    expect(screen.queryByTestId('splash-screen')).toBeNull();
  });

  it('plays once and still ends when the browser blocks storage', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const SplashScreen = await loadPage();

    render(<SplashScreen />);
    expect(screen.getByTestId('splash-screen').dataset.phase).toBe('playing');

    endAnimation(screen.getByTestId('splash-screen'));
    expect(screen.queryByTestId('splash-screen')).toBeNull();
  });

  it('is sent by the server as a still cover, so neither page nor splash flashes', async () => {
    const SplashScreen = await loadPage();

    expect(renderToString(<SplashScreen />)).toContain('data-phase="cover"');
  });

  it('is hidden from assistive technology', async () => {
    const SplashScreen = await loadPage();

    render(<SplashScreen />);

    expect(screen.getByTestId('splash-screen').getAttribute('aria-hidden')).toBe('true');
  });
});
