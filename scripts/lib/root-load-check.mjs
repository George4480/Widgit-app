// A browser test must not load the site's root page by hand. The root page is the
// start menu, not the app, so a test that loads / to get the app gets the wrong page.
// A test that wants the app calls openApp, or loads APP_PATH (test/e2e/support/app.ts).
// The specs that are about the root page itself are listed here.

/**
 * The specs that load the root page on purpose: the routing tests, the start menu's, the production-build test with its own server,
 * and the two Rhythm specs, which test the menu's Rhythm page (a view of the root page) beside the sets it opens and the board maker it links to.
 */
export const ABOUT_THE_ROOT_PAGE = new Set(['test/e2e/site-root.spec.ts', 'test/e2e/hub.spec.ts', 'test/e2e/build.spec.ts', 'test/e2e/rhythm.spec.ts', 'test/e2e/rhythm-make.spec.ts', 'test/e2e/pitch-make.spec.ts', 'test/e2e/resources.spec.ts']);

/** Where the check looks: browser tests and the scripts' specs. */
export const CHECKED = /^(?:test\/e2e|bench)\/.*\.ts$/;

// A call that opens or fetches an address: page.goto(ADDRESS), request.get(ADDRESS), openApp(page, ADDRESS).
// The address is a string or template literal that is the root page: "/", "/?…", "/#…" or "/index.html…",
// after an interpolation such as ${ORIGIN} if there is one. It may start on the line after the paren.
const LOAD = /(?:\.goto\(|\brequest\.get\(|\bopenApp\([^()]*?,)\s*(['"`])(?:\$\{[^}]*\})?\/(?:[?#]|index\.html|\1)/g;

/** Source text with its comments blanked (line breaks kept), so a call named in a comment is not one. */
function withoutComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\/|(^|[^:\\'"`])\/\/[^\n]*/g, (m, lead = '') =>
        lead + m.slice(lead.length).replace(/[^\n]/g, ' '));
}

/** The calls in one file's text that load the root page by hand, with their line numbers. */
export function rootLoads(text) {
    const code = withoutComments(text);
    const lines = text.split('\n');
    const found = [];
    for (const m of code.matchAll(LOAD)) {
        const line = code.slice(0, m.index).split('\n').length;
        found.push({ line, text: lines[line - 1].trim() });
    }
    return found;
}

/** The problems across files: one message for each hand-written load of the root page in a checked file. */
export function rootLoadProblems(files, read, exempt = ABOUT_THE_ROOT_PAGE) {
    const problems = [];
    for (const file of files) {
        if (!CHECKED.test(file) || exempt.has(file)) continue;
        for (const { line, text } of rootLoads(read(file))) problems.push(`${file}:${line}: ${text}`);
    }
    return problems;
}
