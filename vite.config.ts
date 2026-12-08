import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
    server: {
        port: 3000,
        host: '0.0.0.0',
    },
    // Test-mode builds (npm run build:test) also carry the module harness page,
    // test/harness/index.html, which browser tests use to check src/ modules on
    // their own. Production builds are unchanged.
    build: mode === 'test'
        ? {
            rollupOptions: {
                input: {
                    main: fileURLToPath(new URL('./index.html', import.meta.url)),
                    harness: fileURLToPath(new URL('./test/harness/index.html', import.meta.url)),
                },
            },
        }
        : {},
}));
