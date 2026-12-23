// The evaluation example (examples/evaluation-song/) does what its README says: its board and two tracks, added on
// the first screen, and its project file, loaded after them, open as a whole project of sixteen timed steps whose
// videos are thirty seconds long. The example is what the preparation-time protocol and the checks on real devices
// use (docs/verification/), so a change to the app that stops it opening must be seen here first.

import fs from 'node:fs';
import path from 'node:path';
import { hook, openApp, openFile, reportOf } from './support/app';
import { ROOT, uploadFiles } from './support/fixtures';
import { expect, test } from './support/test';

const DIR = path.join(ROOT, 'examples/evaluation-song');
const file = (name: string) => path.join(DIR, name);

test.describe('the evaluation example', () => {
    test('its three files and its project open as the README says: sixteen timed steps, both tracks, and videos of 30 s', {
        tag: ['@C12'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await openApp(page);
        await uploadFiles(page, [file('evaluation-song-board.pdf'), file('evaluation-song-full.wav'), file('evaluation-song-backing.wav')]);
        // The two tracks are sorted by their names: "backing" is the backing track.
        expect(await hook(page, 'getFiles')).toMatchObject({ vocal: 'evaluation-song-full.wav', backing: 'evaluation-song-backing.wav' });
        const said = await openFile(page, {
            name: 'evaluation-song.json', mimeType: 'application/json', buffer: fs.readFileSync(file('evaluation-song.json')),
        });
        // One report: everything is restored, and nothing is missing or repaired.
        expect(said).toEqual([reportOf('Evaluation song', { restored: [
            'The pictures, from "evaluation-song-board.pdf".',
            'The vocal track, "evaluation-song-full.wav".',
            'The backing track, "evaluation-song-backing.wav".',
        ] })]);

        const pages = await hook(page, 'getPages');
        expect(pages.map((p) => p.tiles.length), 'one page of sixteen tiles').toEqual([16]);
        const timings = await hook(page, 'getTimings');
        expect(timings, 'sixteen steps').toHaveLength(16);
        // Each word is sung a second after the last, from two seconds in.
        expect(timings.map((t) => Math.round(t.start * 10) / 10), 'each step starts as its word is sung').toEqual(Array.from({ length: 16 }, (_, i) => 2 + i));
        expect(Math.round(timings[15].end * 10) / 10, 'the last step ends').toBe(18);

        // It opens on the last step, where the videos are made, and the page says how long they will be: the song's
        // thirty seconds, with no word of the sound ending first.
        expect((await hook(page, 'getView')).view).toBe('result-view');
        await expect(page.locator('#length-note')).toHaveText('Video: 30 s');
        await expect(page.locator('#length-tail')).toBeHidden();
        // The two tracks are one recording in step: nothing to put right before the Backing video is made.
        await expect.poll(() => page.evaluate(async () => (await (window as any).__seesongTest.getAlignment()).check?.status), { timeout: 60_000 }).toBe('aligned');
    });

    test('its board and tracks are the fixtures this repository generates, byte for byte', () => {
        // The README says how each file was made: by test/fixtures/generate.mjs, which every test run runs first.
        const made = (rel: string) => fs.readFileSync(path.join(ROOT, 'test/fixtures/out', rel));
        for (const [name, rel] of [
            ['evaluation-song-board.pdf', 'boards/a4p-4x4.pdf'],
            ['evaluation-song-full.wav', 'audio/song30-full-44k.wav'],
            ['evaluation-song-backing.wav', 'audio/song30-backing-44k.wav'],
        ]) {
            expect(fs.readFileSync(file(name)).equals(made(rel)), `${name} is ${rel}`).toBe(true);
        }
    });
});
