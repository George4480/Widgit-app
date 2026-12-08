import { defineConfig } from 'vitest/config';

// Unit tests: pure modules, run in Node. Browser behaviour is covered by the
// Playwright suites in test/e2e.
export default defineConfig({
    test: {
        include: ['test/unit/**/*.test.ts'],
        environment: 'node',
        testTimeout: 30_000,
        // Makes the synthetic fixtures if they are missing or out of date.
        globalSetup: ['test/unit/global-setup.ts'],
    },
});
