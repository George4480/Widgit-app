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

/**
 * pdf.js 6.5 keeps the even-odd fill rule a path was to be filled with when that path is not drawn because it is wholly
 * off the canvas, and fills the next path with it instead: a shape drawn with the usual rule after it can come out with
 * a hole in it. Most of a page is off the canvas when one tile of it is drawn at the size a video shows it (slice B2,
 * sharper drawing; PdfReader.renderArea), and a page area that hides part of a page leaves that part off the canvas too.
 * This makes pdf.js forget the rule once the fill it was for is done, drawn or not, on the same line, so the file's
 * lines do not move. The build stops if pdf.js no longer has the code this changes: the fix must then be looked at again
 * (test/e2e/pdf-reader.spec.ts, "PDF tile parts", shows whether it is still needed).
 */
const PDFJS_FILL = [
    '    if (this.contentVisible && intersect !== null) {',
    '      if (this.pendingEOFill) {',
    '        ctx.fill(path, "evenodd");',
    '        this.pendingEOFill = false;',
    '      } else {',
    '        ctx.fill(path);',
    '      }',
    '    }',
    '    if (needRestore) {',
].join('\n');
const PDFJS_FILL_FIXED = PDFJS_FILL.replace(/\n {4}\}\n {4}if \(needRestore\) \{$/, '\n    } this.pendingEOFill = false;\n    if (needRestore) {');
function pdfjsEvenOddFix(): Plugin {
    return {
        name: 'see-song-pdfjs-even-odd-fix',
        enforce: 'pre',
        transform(code, id) {
            if (!/[\\/]pdfjs-dist[\\/](legacy[\\/])?build[\\/]pdf\.mjs$/.test(id.split('?')[0])) return null;
            if (code.split(PDFJS_FILL).length !== 2) {
                this.error('pdf.js no longer has the fill code vite.config.ts fixes (pdfjsEvenOddFix): look at the fix again.');
            }
            return { code: code.replace(PDFJS_FILL, PDFJS_FILL_FIXED), map: null };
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
    plugins: [pdfjsEvenOddFix(), appVersions()],
    // pdf.js is served as it is, not bundled ahead by the dev server, so the fix above reaches it there too.
    optimizeDeps: { exclude: ['pdfjs-dist'] },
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
