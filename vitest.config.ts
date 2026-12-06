import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: [
      'src/**/*.test.ts',
      'convex/**/*.test.ts',
      'test/**/*.test.ts',
      'evals/**/*.test.ts',
      'scripts/**/*.test.ts',
    ],
    environment: 'node',
  },
})
