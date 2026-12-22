export type ThemePreference = 'light' | 'dark';

/**
 * Holds only `light` or `dark`; no cookie, or any other value, means Light. The server reads it to send each page in
 * the right theme from the start, which browser storage could not do. Not secret, not trusted.
 */
export const THEME_COOKIE = 'itam_theme';
/** Carries a new choice to this site's other open tabs in the same browser. */
export const THEME_CHANNEL = 'itam.theme';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export function parseThemePreference(value: string | undefined): ThemePreference {
  return value === 'dark' ? 'dark' : 'light';
}

export function currentThemePreference(): ThemePreference {
  return parseThemePreference(document.documentElement.dataset.theme);
}

function showTheme(preference: ThemePreference): void {
  const root = document.documentElement;

  // Elements with colour transitions would otherwise change a moment after the rest.
  root.dataset.themeChanging = '';
  root.dataset.theme = preference;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      delete root.dataset.themeChanging;
    });
  });
}

/** Switches every open tab at once and remembers the choice in this browser. */
export function applyThemePreference(preference: ThemePreference): void {
  showTheme(preference);

  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${THEME_COOKIE}=${preference}; Path=/; Max-Age=${String(ONE_YEAR_SECONDS)}; SameSite=Lax${secure}`;

  const channel = new BroadcastChannel(THEME_CHANNEL);
  channel.postMessage(preference);
  channel.close();
}

/** Follows choices made in other tabs. Returns the function that stops following. */
export function followOtherTabs(onChange: (preference: ThemePreference) => void): () => void {
  const channel = new BroadcastChannel(THEME_CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (data !== 'light' && data !== 'dark') return;
    if (data !== currentThemePreference()) showTheme(data);
    onChange(data);
  };
  return () => {
    channel.close();
  };
}
