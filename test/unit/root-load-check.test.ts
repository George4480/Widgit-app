import { describe, expect, it } from 'vitest';
import { rootLoads } from '../../scripts/lib/root-load-check.mjs';

describe('rootLoads: a test that loads / by hand', () => {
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

    it('says which line and what it says', () => {
        expect(rootLoads("const a = 1;\n    await page.goto('/');\n")).toEqual([{ line: 2, text: "await page.goto('/');" }]);
    });

    it('leaves every other load alone', () => {
        const text = [
            'await page.goto(APP_PATH);',
            "await page.goto('/seesong/');",
            "await page.goto('/?menu');",
            "await page.goto('/index.html');",
            "await page.goto('/test/harness/index.html');",
            'await page.goto(`${ORIGIN}${APP_PATH}`);',
            'await openApp(page);',
            "await openApp(page, '/seesong/');",
            "const root = '/';",
        ].join('\n');
        expect(rootLoads(text)).toEqual([]);
    });
});
