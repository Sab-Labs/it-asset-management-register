import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_COOKIE, applyThemePreference, parseThemePreference } from './theme';

function resetTheme(): void {
  document.cookie = `${THEME_COOKIE}=; Path=/; Max-Age=0`;
  delete document.documentElement.dataset.theme;
}

beforeEach(resetTheme);
afterEach(() => {
  resetTheme();
  vi.restoreAllMocks();
});

describe('parseThemePreference', () => {
  it.each(['light', 'dark'])('accepts %s', (value) => {
    expect(parseThemePreference(value)).toBe(value);
  });

  it.each([undefined, '', 'system', 'DARK', 'dark ', 'blue', '"><script>'])(
    'treats %j as Light',
    (value) => {
      expect(parseThemePreference(value)).toBe('light');
    },
  );
});

describe('applyThemePreference', () => {
  it.each(['light', 'dark'] as const)('applies and remembers %s', (preference) => {
    applyThemePreference(preference);

    expect(document.documentElement.dataset.theme).toBe(preference);
    expect(document.cookie).toContain(`${THEME_COOKIE}=${preference}`);
  });

  it('switches from Dark back to Light and remembers that', () => {
    applyThemePreference('dark');

    applyThemePreference('light');

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.cookie).toContain(`${THEME_COOKIE}=light`);
  });

  it('keeps the cookie for a year, on this site only', () => {
    const write = vi.spyOn(document, 'cookie', 'set');

    applyThemePreference('dark');

    expect(write).toHaveBeenCalledWith(
      `${THEME_COOKIE}=dark; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
  });

  it('marks the cookie Secure on an encrypted connection', () => {
    vi.stubGlobal('location', { protocol: 'https:' });
    const write = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => undefined);

    applyThemePreference('dark');

    expect(write).toHaveBeenCalledWith(expect.stringMatching(/; Secure$/));
    vi.unstubAllGlobals();
  });
});
