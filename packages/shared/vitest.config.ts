import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      reporter: ['text', 'html', 'lcov'],
      // Scoring algorithms and the password policy must stay >= 90 % covered.
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
