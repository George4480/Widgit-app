import { describe, expect, it } from 'vitest';
import { ABOUT_THE_ROOT_PAGE, rootLoadProblems, rootLoads } from '../../scripts/lib/root-load-check.mjs';

describe('rootLoads: a test that loads the root page by hand', () => {
    it('finds a literal load of the root address, in any quote style', () => {
        const text = [
            "await page.goto('/');",
            'await page.goto("/");',
            'await page.goto(`/`);',
            "  await page.goto( '/' )",
            "await openApp(page, '/');",
        ].join('\n');
        expect(rootLoads(text).map((f) => f.line)).toEqual([1, 2, 3, 4, 5]);
    });

    it('finds the other ways to ask for the root page: a query, a hash, index.html, a template, a request, a call over lines', () => {
        const text = [
            "await page.goto('/?title=a');",
            "await page.goto('/#where');",
            "await page.goto('/index.html');",
            "await page.goto('/index.html?x=1');",
            'await page.goto(`/?x=${y}`);',
            'await page.goto(`${ORIGIN}/`);',
            'await page.goto(`${BASE_URL}/?menu`);',
            "const r = await page.request.get('/');",
            'await page.goto(',
            "    '/',",
            ');',
            "await openApp(page,\n    '/?x=1');",
        ].join('\n');
        expect(rootLoads(text).map((f) => f.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 12]);
    });

    it('says which line and what it says', () => {
        expect(rootLoads("const a = 1;\n    await page.goto('/');\n")).toEqual([{ line: 2, text: "await page.goto('/');" }]);
    });

    it('leaves every other load alone', () => {
        const text = [
            'await page.goto(APP_PATH);',
            "await page.goto('/seesong/');",
            "await page.goto('/seesong/?x=1#y');",
            "await page.goto('/test/harness/index.html');",
            "await page.goto('/docs/design/start-menu/index.html');",
            'await page.goto(`${ORIGIN}${APP_PATH}`);',
            "await page.goto('about:blank');",
            'await openApp(page);',
            "await openApp(page, '/seesong/');",
            "const root = '/';",
            "map.get('/');",
        ].join('\n');
        expect(rootLoads(text)).toEqual([]);
    });

    it('does not count a call named in a comment', () => {
        const text = [
            "// a test must not page.goto('/') by hand",
            "/* nor page.goto('/?x')",
            "   over lines */",
            "await page.goto(APP_PATH); // not page.goto('/')",
            "await page.goto('/'); // this one is real",
        ].join('\n');
        expect(rootLoads(text)).toEqual([{ line: 5, text: "await page.goto('/'); // this one is real" }]);
    });
});

describe('rootLoadProblems: which files are looked at', () => {
    const files = new Map<string, string>([
        ['test/e2e/a.spec.ts', "await page.goto('/');"],
        ['test/e2e/characterisation/b.spec.ts', "await page.goto('/?x');"],
        ['bench/c.spec.ts', "await openApp(page, '/');"],
        ['test/e2e/site-root.spec.ts', "await page.goto('/');"],
        ['test/e2e/build.spec.ts', 'await page.goto(`${ORIGIN}/`);'],
        ['test/unit/d.test.ts', "await page.goto('/');"],
        ['scripts/e.mjs', "await page.goto('/');"],
        ['test/e2e/clean.spec.ts', 'await page.goto(APP_PATH);'],
    ]);
    const problems = rootLoadProblems([...files.keys()], (f) => files.get(f)!);

    it('checks browser tests and bench specs, one message for each load', () => {
        expect(problems).toEqual([
            "test/e2e/a.spec.ts:1: await page.goto('/');",
            "test/e2e/characterisation/b.spec.ts:1: await page.goto('/?x');",
            "bench/c.spec.ts:1: await openApp(page, '/');",
        ]);
    });

    it('lets the specs that are about the root page load it', () => {
        expect(ABOUT_THE_ROOT_PAGE).toEqual(new Set(['test/e2e/site-root.spec.ts', 'test/e2e/hub.spec.ts', 'test/e2e/build.spec.ts', 'test/e2e/rhythm.spec.ts', 'test/e2e/rhythm-make.spec.ts', 'test/e2e/pitch-make.spec.ts', 'test/e2e/resources.spec.ts']));
        expect(problems.some((p) => /^test\/e2e\/(?:site-root|hub|build)\.spec\.ts/.test(p))).toBe(false);
    });

    it('leaves unit tests and scripts alone', () => {
        expect(problems.some((p) => p.startsWith('test/unit') || p.startsWith('scripts'))).toBe(false);
    });
});
