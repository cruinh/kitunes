import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    conditions: ['node'],
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
