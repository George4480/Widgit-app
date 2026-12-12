// A test must not load the site's root address by hand. The root page sends
// visitors on to the app (index.html), so a load of / races its redirect: the
// load can settle on either page. A test that wants the app calls openApp, or
// loads APP_PATH (test/e2e/support/app.ts), and one about the root page itself
// is listed in scripts/check-repo.mjs.

/** The lines of a test file that load the root address with a literal: page.goto('/') or openApp(page, '/'). */
export function rootLoads(text) {
    const found = [];
    text.split('\n').forEach((line, i) => {
        if (/\.goto\(\s*(['"`])\/\1/.test(line) || /\bopenApp\([^)]*,\s*(['"`])\/\1/.test(line)) {
            found.push({ line: i + 1, text: line.trim() });
        }
    });
    return found;
}
