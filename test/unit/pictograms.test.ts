// The drawings of the Create pages, kept in one sprite at the top of resource-creator/index.html (<symbol id="pi-NAME">).
// A name that is not there draws nothing and tells nobody: its card is left empty. scripts/check-repo.mjs reads the names
// in the page itself and those given to pi(); this reads the names the code writes as an address, as a practice view does
// when its Play becomes Stop (src/workspace/practice-view.ts), and that every drawing has something drawn in it.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const page = fs.readFileSync(path.join(ROOT, 'resource-creator/index.html'), 'utf8');
/** Every drawing in the sprite, by name, with what is in it. */
const sprite = new Map([...page.matchAll(/<symbol\b[^>]*\bid="(pi-[a-z0-9-]+)"[^>]*>([\s\S]*?)<\/symbol>/g)].map((m) => [m[1], m[2]]));
const code = ['index.tsx', ...(fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/${f}`)];

describe('the pictograms the code asks for by name', () => {
    it('every one is in the sprite', () => {
        const asked = code.flatMap((file) => [...fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/['"`]#(pi-[a-z0-9-]+)['"`]/g)].map((m) => ({ name: m[1], file })));
        expect(asked.map((a) => a.name), 'Play and Stop, by which this is known to read them').toEqual(expect.arrayContaining(['pi-play', 'pi-stop']));
        expect(asked.filter((a) => !sprite.has(a.name))).toEqual([]);
    });

    it('every one in the sprite has something drawn in it', () => {
        expect(sprite.size).toBeGreaterThan(40);
        for (const [name, drawn] of sprite) expect(drawn, name).toMatch(/<(path|rect|circle|ellipse|line|polyline|polygon|text)\b/);
    });
});
