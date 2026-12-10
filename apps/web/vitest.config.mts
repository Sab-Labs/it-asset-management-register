import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/lib/**', 'src/features/**'],
      // Server-only helpers need a running Next.js request; they are covered end to end.
      exclude: ['src/lib/server-api.ts', 'src/lib/session.ts', 'src/lib/page-data.ts'],
      thresholds: { lines: 80, branches: 70 },
    },
  },
});
