import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
    server: {
        port: 3000,
        host: '0.0.0.0',
        // test/private/ holds real boards and songs, and private runs' results and
        // report (test/README.md, "Private runs"). This server listens on every
        // network interface, so it must never serve that folder. A deny list
        // replaces Vite's own, so Vite's defaults are repeated first.
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/test/private/**'] },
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
