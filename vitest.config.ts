import { defineConfig } from 'vitest/config';

// Unit tests: pure modules, run in Node. Browser behaviour is covered by the
// Playwright suites in test/e2e.
export default defineConfig({
    test: {
        include: ['test/unit/**/*.test.ts'],
        environment: 'node',
        testTimeout: 30_000,
    },
});
