// Golden frames of a board of bells in See Song's lanes: the pictures the preview and the exports draw, pixel for pixel.
//
// A board of cards has no bars (docs/cohesion.md, stage C), so these frames are the lanes of golden.spec.ts with no time
// signature, no bar lines and eight beats a page, in the key chosen for the video's sound. Every frame is drawn through
// the test hook at a video-frame time (i / 30 s), as golden.spec.ts draws its own; comparison is support/golden.ts.
//
// The board is support/bells.ts's: do, re, mi; sol for two beats, over the middle of a line of eight; la for two; the
// high do for four, over the end of the first page; do. Twelve beats at 80 a minute after a count-in of four.
//
// Goldens change only in a commit marked [visual], or [fix] when the fix shows:
//   npm run test:e2e -- golden --update-snapshots=all

import type { Page, TestInfo } from '@playwright/test';
import { hook, pngSize } from './support/app';
import { setAudio } from './support/audio';
import { BOARD_BEATS, beatMiddle, makeTheBoard } from './support/bells';
import { compareGolden } from './support/golden';
import { chooseLanes } from './support/stave';
import { expect, test } from './support/test';

const FPS = 30;
const LANES = ['lanes', 'lanesGrid'] as const;
interface Moment { readonly name: string; readonly t: number }
/** The video frame nearest the middle of a beat, where nothing is changing. */
const beat = (b: number): Moment => ({ name: `beat${b}`, t: Math.round(beatMiddle(b) * FPS) / FPS });

/** Frames of the board in both lanes styles at one height, each compared with its golden file. */
async function shoot(page: Page, testInfo: TestInfo, prefix: string, height: 360 | 720, moments: readonly Moment[]): Promise<void> {
    for (const style of LANES) {
        await chooseLanes(page, style);
        const hashes = new Set<string>();
        for (const [i, m] of moments.entries()) {
            const png = await hook(page, 'frameAtSize', m.t, height);
            if (i === 0) expect(await pngSize(page, png)).toEqual({ w: (height * 16) / 9, h: height });
            hashes.add(compareGolden(testInfo, png, ['lanes', `${prefix}-${style}-${m.name}.png`]));
        }
        // A suite of blank or frozen frames would record blank goldens.
        if (moments.length > 3) expect(hashes.size, `${style}: distinct frames`).toBeGreaterThanOrEqual(3);
    }
}

test.describe('golden frames: a board of bells in the lanes', () => {
    test.describe.configure({ timeout: 300_000 });

    test('lanes: a board of bells, Lanes and Lanes grid, 640×360 and 1280×720, with do on C and on B flat', { tag: '@golden' }, async ({ page }, testInfo) => {
        await makeTheBoard(page);
        const cues: { start: number; end: number }[] = await hook(page, 'getTimings');
        expect(cues.length, 'one cue a card').toBe(7);
        expect(cues[0].start, 'a count-in of four at 80 beats a minute').toBeCloseTo(3, 6);
        expect(cues[cues.length - 1].end, 'twelve beats').toBeCloseTo(3 + 0.75 * BOARD_BEATS, 6);
        // In the count-in, where nothing is lit; sol struck (beat 3) and held (beat 4), with no bar line between; the high
        // do struck on the page's last beat (7) and written again on the next page (8), tied in; the last card; and a
        // second after the music's end, the last beat held.
        const moments: Moment[] = [
            { name: 'countin', t: 1.5 }, beat(0), beat(3), beat(4), beat(7), beat(8), beat(11),
            { name: 'end', t: Math.round((cues[cues.length - 1].end + 1) * FPS) / FPS },
        ];
        await shoot(page, testInfo, 'board-360', 360, moments);
        // At twice the size: the held bell, ringed, with its length; and the bell written again, paler, its edge in dashes.
        await shoot(page, testInfo, 'board-720', 720, [beat(4), beat(8)]);
        // With do on B flat: two flats on the stave, do under middle C, and "do is B flat" in the grid's fourth square.
        await setAudio(page, { key: 58 });
        await shoot(page, testInfo, 'board-bflat-360', 360, [beat(0), beat(4)]);
    });
});
