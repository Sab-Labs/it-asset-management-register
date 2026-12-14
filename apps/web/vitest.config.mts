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
      // Every source file counts (CODING_GUIDELINES.md: exclusions only for generated code).
      include: ['src/**/*.{ts,tsx}'],
      thresholds: {
        lines: 80,
        branches: 70,
        // Session, API access and error handling: security-critical code (CC-05).
        'src/lib/**': { lines: 90, branches: 90 },
      },
    },
  },
});
