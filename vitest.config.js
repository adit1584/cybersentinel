import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/test/**/*.test.js', 'eval/**/*.test.js'],
    environment: 'node',
    // Test-only values; integration tests need `npm run db:up`.
    env: {
      NODE_ENV: 'test',
      // Set (even empty) so .env cannot supply a real key: tests must never call the model.
      GROQ_API_KEY: '',
      AUTO_INVESTIGATE: 'false',
      JWT_SECRET: 'test-only-jwt-secret-0123456789abcdef0123456789abcdef',
      ENCRYPTION_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
    },
    // One file at a time: they share one small database server.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
