import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Fixed palette colours do not follow the theme; components use the names in theme.css instead.
const FIXED_PALETTE =
  /\b(?:bg|text|border|ring|fill|stroke|divide|outline)-(?:slate|gray|zinc|neutral|stone|red|rose|amber|yellow|orange|green|emerald|teal|sky|blue|indigo|violet|purple|cyan)-\d+/g;
const folder = join(process.cwd(), 'src/design-system');
const components = readdirSync(folder).filter(
  (name) => name.endsWith('.tsx') && !name.endsWith('.test.tsx'),
);

describe('theme colours', () => {
  it.each(components)('%s uses no colour that ignores the theme', (name) => {
    expect(readFileSync(join(folder, name), 'utf8').match(FIXED_PALETTE)).toBeNull();
  });
});

describe('theme.css', () => {
  it('never lets the device choose the theme', () => {
    const css = readFileSync(join(folder, 'theme.css'), 'utf8');

    expect(css).not.toMatch(/color-scheme:\s*light dark/);
    expect(css).not.toMatch(/prefers-color-scheme/);
  });
});
