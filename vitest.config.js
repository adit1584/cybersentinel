import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/test/**/*.test.js', 'eval/**/*.test.js'],
    environment: 'node',
    // Test-only values; integration tests need `npm run db:up`.
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-only-jwt-secret-0123456789abcdef0123456789abcdef',
      ENCRYPTION_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
    },
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
