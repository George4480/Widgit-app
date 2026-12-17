import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/**
 * The Rhythm version of the app lives at /resource-creator-rhythm/. It is the same page and the same script as
 * /resource-creator/ (the app reads its version from the address), so it is not a second source file: the build emits
 * a copy of the built app page, and the dev server answers the version's address with the app page.
 */
const VERSIONS = ['rhythm', 'syllables', 'pitch', 'handsigns', 'notation', 'pitches'];
function appVersions(): Plugin {
    return {
        name: 'see-song-app-versions',
        enforce: 'post',
        generateBundle(_options, bundle) {
            const app = bundle['resource-creator/index.html'];
            if (!app || app.type !== 'asset') return;
            for (const v of VERSIONS) {
                this.emitFile({ type: 'asset', fileName: `resource-creator-${v}/index.html`, source: app.source });
            }
        },
        configureServer(server) {
            server.middlewares.use((req, _res, next) => {
                const m = /^\/resource-creator-([a-z]+)\/(\?.*)?$/.exec(req.url ?? '');
                if (m && VERSIONS.includes(m[1])) req.url = '/resource-creator/index.html' + (m[2] ?? '');
                next();
            });
        },
        configurePreviewServer(server) {
            server.middlewares.use((req, _res, next) => {
                const m = /^\/resource-creator-([a-z]+)\/(\?.*)?$/.exec(req.url ?? '');
                if (m && VERSIONS.includes(m[1])) req.url = `/resource-creator-${m[1]}/index.html` + (m[2] ?? '');
                next();
            });
        },
    };
}

const page = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig(({ mode }) => ({
    // More than one page: the site's root page (index.html) and the app (resource-creator/index.html,
    // served at /resource-creator/). 'mpa' makes the dev and preview servers serve each page's own
    // index.html and answer an unknown address with 404, where the default ('spa') would
    // answer it with the first page.
    appType: 'mpa',
    plugins: [appVersions()],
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
                'resource-creator': page('./resource-creator/index.html'),
                // The old address of the app: a small page that sends a visitor on to the new one.
                seesong: page('./seesong/index.html'),
                // The premade activities of Rhythm and Pitch (the menu's Resources tiles): resources/#rhythm, resources/#pitch.
                resources: page('./resources/index.html'),
                // Test-mode builds (npm run build:test) also carry the module harness page,
                // test/harness/index.html, which browser tests use to check src/ modules on
                // their own. Production builds do not.
                ...(mode === 'test' ? { harness: page('./test/harness/index.html') } : {}),
            },
        },
    },
}));
