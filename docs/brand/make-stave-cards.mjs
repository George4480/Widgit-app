// Make the stave cards' pictures for the Notation board maker (not part of the build).
//
//     node docs/brand/make-stave-cards.mjs
//
// Draws every note of src/notation/stave.ts at 1024 px, as the Notation board makers use them:
//  - stave cards, the note black: with its pitch beneath (src/teach/cards/staff-<note>.jpg) and with no pitch written
//    (staff-<note>-bare.jpg, for the board maker's "Show the pitch" box, as the hand signs have a "Show the word" box).
//    Never in a bell's colour: that colour is a scale point (do is scale point 1, wherever the key puts it), and a note
//    on the stave is a pitch;
//  - the pitch cards (pitch-<note>.jpg): the note's pitch, C to high C, for the pitch-card board maker.
// The drawing is the app's own: the module is bundled with esbuild and run in
// Chromium (Playwright), with the app's Andika font for the pitch, and each card is read back as a
// lossless PNG. Pillow then saves it as the other cards are saved (docs/brand/make-card-art.py): JPEG at quality 88 with
// full-resolution colour, and nothing but the picture's own segments (`npm run lint` checks every byte). With the
// Chromium of Playwright 1.63.0 and Pillow 13.0.0 it reproduces the committed files byte for byte.
//
// No picture file is the source of these cards, so their provenance records say only that they were drawn here.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'src', 'teach', 'cards');
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const bundle = await esbuild.build({
    entryPoints: [path.join(root, 'src', 'notation', 'stave.ts')],
    bundle: true, format: 'iife', globalName: 'Stave', write: false, target: 'es2022',
});
const font = fs.readFileSync(path.join(root, 'src', 'assets', 'fonts', 'andika-latin-700-normal.woff2')).toString('base64');

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<!DOCTYPE html><style>@font-face { font-family: 'Andika'; font-weight: 700; src: url(data:font/woff2;base64,${font}) format('woff2'); }</style>`);
await page.addScriptTag({ content: bundle.outputFiles[0].text });
const cards = await page.evaluate(async () => {
    await document.fonts.load('700 112px Andika');
    if (!document.fonts.check('700 112px Andika')) throw new Error('The Andika font did not load.');
    const S = globalThis.Stave;
    const made = {};
    const draw = (paint) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = S.LAYOUT.side;
        paint(canvas.getContext('2d'));
        return canvas.toDataURL('image/png').split(',')[1];
    };
    for (const note of S.STAVE_NOTES) {
        for (const bare of [false, true]) {
            made[`staff-${note}${bare ? '-bare' : ''}`] = draw((ctx) => S.drawStaveCard(ctx, note, { words: !bare }));
        }
        made[`pitch-${note}`] = draw((ctx) => S.drawPitchCard(ctx, note));
    }
    return made;
});
await browser.close();

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stave-cards-'));
for (const [name, data] of Object.entries(cards)) fs.writeFileSync(path.join(tmp, `${name}.png`), Buffer.from(data, 'base64'));
execFileSync('python3', ['-I', '-c', `
import os, sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
for name in sorted(os.listdir(src)):
    im = Image.open(os.path.join(src, name)).convert('RGB')
    assert im.size == (1024, 1024), name
    im.save(os.path.join(dst, name[:-4] + '.jpg'), 'JPEG', quality=88, subsampling=0, optimize=False)
    print('wrote', name[:-4] + '.jpg')
`, tmp, out], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true });
