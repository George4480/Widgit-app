import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig(({ mode }) => ({
    // More than one page: the site's root page (index.html) and the app (seesong/index.html,
    // served at /seesong/). 'mpa' makes the dev and preview servers serve each page's own
    // index.html and answer an unknown address with 404, where the default ('spa') would
    // answer it with the first page.
    appType: 'mpa',
    server: {
        port: 3000,
        host: '0.0.0.0',
        // test/private/ holds real boards and songs, and private runs' results and
        // report (test/README.md, "Private runs"). This server listens on every
        // network interface, so it must never serve that folder. A deny list
        // replaces Vite's own, so Vite's defaults are repeated first.
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/test/private/**'] },
    },
    build: {
        rollupOptions: {
            input: {
                main: page('./index.html'),
                seesong: page('./seesong/index.html'),
                // Test-mode builds (npm run build:test) also carry the module harness page,
                // test/harness/index.html, which browser tests use to check src/ modules on
                // their own. Production builds do not.
                ...(mode === 'test' ? { harness: page('./test/harness/index.html') } : {}),
            },
        },
    },
}));
