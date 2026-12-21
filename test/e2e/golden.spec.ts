// Golden frames: the pictures the preview and the exports draw, pixel for pixel.
//
// Every frame is drawn through the test hook at a video-frame time (i / 30 s, the
// times an export draws), after every picture has decoded and the fonts are
// ready. Nothing here is a screenshot of playback.
//   - 360 draws the preview canvas (640×360), as __importProbe.frameAt does;
//   - 720 and 1080 draw at those export sizes through the app's own
//     beginHiResRender/endHiResRender, as an export does.
//
// Comparison: see support/golden.ts. GOLDEN_EXACT=1 requires every PNG to be byte
// for byte its golden file.
//
// Goldens change only in a commit marked [visual], or [fix] when the fix shows:
//   npm run test:e2e -- golden --update-snapshots=all

import type { Page, TestInfo } from '@playwright/test';
import { hook, pngSize } from './support/app';
import { compareGolden } from './support/golden';
import { buildProject } from './support/project';
import { revealSettings } from './support/settings';
import { makeVideo, startMaking, writeTheFixture } from './support/stave';
import { expect, test } from './support/test';

const FPS = 30;
/** The progressive video's title card (PROGRESSIVE_TITLE_SEC). */
const TITLE_SEC = 2.5;
const MODES = ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical'] as const;
/** Offered only for a tune written on the stave, so not among "every mode" of a board of cards. */
const LANES = ['lanes', 'lanesGrid'] as const;
type Mode = (typeof MODES)[number] | (typeof LANES)[number];

interface Moment { name: string; t: number }

interface Timeline {
    /** Start and end of every step, in order. */
    steps: { start: number; end: number }[];
    /** A single export's length, as the export works it out. */
    videoSec: number;
}

async function timeline(page: Page): Promise<Timeline> {
    const steps = await hook(page, 'getTimings');
    const levels = (await hook(page, 'getStages')).config.levelCount + 1;
    // The progressive video is (levels) × (title card + one performance).
    const total = await hook(page, 'progressiveDurationSec');
    return { steps, videoSec: total / levels - TITLE_SEC };
}

/** The video frame nearest to t. */
const frameOf = (t: number) => Math.round(t * FPS);
const at = (name: string, frame: number): Moment => ({ name, t: frame / FPS });
const midStep = (tl: Timeline, k: number) => frameOf((tl.steps[k].start + tl.steps[k].end) / 2);
/** The video's last frame: an export draws ceil(length × 30) frames. */
const lastFrame = (tl: Timeline) => Math.ceil(tl.videoSec * FPS - 1e-6) - 1;

/**
 * Half a second before the first tile (mid-way through the intro fades, which
 * run through the last second before it), the first tile, mid-way through
 * tile 3, one frame either side of the change to tile 4, mid-way through the
 * last tile, and the video's last frame.
 * The frame on which a change falls is left out: a tap is stored to the
 * microsecond, so which side of it that frame lands is chance.
 */
function keyMoments(tl: Timeline): Moment[] {
    const change = frameOf(tl.steps[3].start);
    return [
        at('intro', frameOf(Math.max(0, tl.steps[0].start - 0.5))),
        at('tile1', frameOf(tl.steps[0].start) + 1),
        at('tile3', midStep(tl, 2)),
        at('tile4-before', change - 1),
        at('tile4-after', change + 1),
        at('last', midStep(tl, tl.steps.length - 1)),
        at('end', lastFrame(tl)),
    ];
}

async function showMode(page: Page, mode: Mode): Promise<void> {
    // The buttons' values are the styles in this order.
    await page.locator(`.seg-group[data-style="displayMode"] button[data-value="${[...MODES, ...LANES].indexOf(mode)}"]`).click();
    await expect.poll(async () => (await hook(page, 'getStyle')).presentationMode).toBe(mode);
}

/** Frames of one project in the given modes, at one height. */
async function shoot(
    page: Page, testInfo: TestInfo, project: string, prefix: string, height: number,
    modes: readonly Mode[], moments: Moment[],
    draw: (t: number) => Promise<string> = (t) => hook(page, 'frameAtSize', t, height),
): Promise<void> {
    for (const mode of modes) {
        await showMode(page, mode);
        const hashes = new Set<string>();
        for (const [i, m] of moments.entries()) {
            const png = await draw(m.t);
            if (i === 0) expect(await pngSize(page, png)).toEqual({ w: (height * 16) / 9, h: height });
            hashes.add(compareGolden(testInfo, png, [project, `${prefix}-${mode}-${m.name}.png`]));
        }
        // A suite of blank or frozen frames would record blank goldens.
        if (moments.length > 3) expect(hashes.size, `${project} ${mode}: distinct frames`).toBeGreaterThanOrEqual(3);
    }
}

test.describe('golden frames', () => {
    test.describe.configure({ timeout: 300_000 });

    for (const project of ['basic', 'multipage-repeats', 'image-board']) {
        test(`${project}: every mode, 640×360`, { tag: '@golden' }, async ({ page }, testInfo) => {
            await buildProject(page, project);
            const tl = await timeline(page);
            await shoot(page, testInfo, project, '360', 360, MODES, keyMoments(tl));
        });
    }

    test('basic: every mode, 1280×720', { tag: '@golden' }, async ({ page }, testInfo) => {
        await buildProject(page, 'basic');
        await shoot(page, testInfo, 'basic', '720', 720, MODES, keyMoments(await timeline(page)));
    });

    test('basic: every mode mid-way through tile 3, 1920×1080', { tag: '@golden' }, async ({ page }, testInfo) => {
        await buildProject(page, 'basic');
        const tl = await timeline(page);
        await shoot(page, testInfo, 'basic', '1080', 1080, MODES, [at('tile3', midStep(tl, 2))]);
    });

    test('basic: beat pulse, then reduced motion, 640×360', { tag: '@golden' }, async ({ page }, testInfo) => {
        // The computer's reduced-motion setting is followed by Reduce animation
        // (src/ui/reduce-animation.ts) until a person chooses it here: the pop and
        // the hop dot (the beat pulse, off by default, so it is turned on here),
        // the phrase line's slide and the intro fades all stop. The 'pulse' set
        // draws them; the 'reduced' set must not (its intro frames are a cut: the
        // title card alone, and an empty phrase line, until the first tile).
        await buildProject(page, 'basic');
        await page.locator('#style-beat-pulse').check();
        await expect.poll(async () => (await hook(page, 'getStyle')).beatPulse).toBe(true);
        const moments = keyMoments(await timeline(page));
        await shoot(page, testInfo, 'basic', 'pulse', 360, ['conveyor'], moments);
        // One frame into tile 1 the pop and the hop dot are drawn (they last
        // 0.15 s and 0.3 s), so this frame must change under reduced motion.
        const tile1 = moments.find((m) => m.name === 'tile1')!.t;
        const moving = await hook(page, 'frameAtSize', tile1, 360);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect(await hook(page, 'frameAtSize', tile1, 360), 'reduced motion stops the pop and the hop dot').not.toBe(moving);
        await shoot(page, testInfo, 'basic', 'reduced', 360, ['conveyor', 'phraseLine'], moments);
    });

    test('multipage-repeats: every stage, conveyor and sheet', { tag: '@golden' }, async ({ page }, testInfo) => {
        const spec = await buildProject(page, 'multipage-repeats');
        const tl = await timeline(page);
        // Mid-way through the first step each stage hides, then the last frame.
        const firstHidden = Object.keys(spec.stages!.assign!).sort().map((k) => spec.stages!.assign![k][0]);
        const moments = [...firstHidden.map((s) => at(`step${s}`, midStep(tl, s - 1))), at('end', lastFrame(tl))];
        for (let stage = 0; stage <= spec.stages!.count; stage++) {
            await shoot(page, testInfo, 'multipage-repeats', `stage${stage}`, 360, ['conveyor', 'sheet'], moments,
                (t) => hook(page, 'exportFrameAt', 'stage', t, 360, { stage }));
        }
    });

    test('multipage-repeats: a hidden tile\'s mask at 1280×720, conveyor and sheet', { tag: '@golden' }, async ({ page }, testInfo) => {
        // The mask's margin and corners grow with the frame, as every other size in it does (slice B2): at 720 they
        // are twice what the 640×360 stage goldens show.
        const spec = await buildProject(page, 'multipage-repeats');
        const tl = await timeline(page);
        const [stage, steps] = Object.entries(spec.stages!.assign!).sort()[0];
        const level = Number(stage.replace(/\D/g, '')) || 1;
        await shoot(page, testInfo, 'multipage-repeats', `stage${level}-720`, 720, ['conveyor', 'sheet'], [at(`step${steps[0]}`, midStep(tl, steps[0] - 1))],
            (t) => hook(page, 'exportFrameAt', 'stage', t, 720, { stage: level }));
    });

    test('lanes: a tune written on the stave, Lanes and Lanes grid, 640×360 and 1280×720', { tag: '@golden' }, async ({ page }, testInfo) => {
        // The brief's tune (support/stave.ts), written in Notation's Create and shown in See Song's lanes: G major, 4/4,
        // 80 beats a minute, one cue a beat after a count-in of four. Moments: in the count-in, where nothing is lit; the
        // middle of each beat on which a lane changes (beats 3 and 4 are the F sharp held over the bar line, its two
        // cards tied; 5 is the rest); and the video's last frame, the last beat held. Nothing moves within a beat.
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        await revealSettings(page);
        const tl = await timeline(page);
        expect(tl.steps.length, 'one cue a beat').toBe(8);
        const beats = [0, 1, 3, 4, 5, 7].map((b) => at(`beat${b}`, midStep(tl, b)));
        const moments = [at('countin', frameOf(tl.steps[0].start - 1.5)), ...beats, at('end', lastFrame(tl))];
        await shoot(page, testInfo, 'lanes', '360', 360, LANES, moments);
        // The tie, at twice the size: each card's ring, picture and length, and the arc under the two.
        await shoot(page, testInfo, 'lanes', '720', 720, LANES, beats.filter((m) => m.name === 'beat3' || m.name === 'beat4'));
        // With Bell colours: the note heads and the bells in their scale points' colours, the lit box pale in a gold frame.
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#stave-maker')).toBeVisible();
        await page.getByRole('switch', { name: 'Bell colours' }).check();
        await makeVideo(page);
        await revealSettings(page);
        await shoot(page, testInfo, 'lanes', 'colours-360', 360, LANES, beats.filter((m) => m.name === 'beat3'));
    });

    for (const project of ['round', 'canon']) {
        test(`${project}: conveyor, 640×360 and 1280×720`, { tag: '@golden' }, async ({ page }, testInfo) => {
            // The other modes don't draw rounds or canons.
            await buildProject(page, project);
            const tl = await timeline(page);
            // Quarter points catch the following voices and their count-ins. As
            // with key moments, none may fall on the frame of a tile change, so
            // one that does moves on a frame. The following voices enter on
            // the leader's steps, whose taps are whole seconds in these
            // projects, so they change on the leader's frames too.
            const changes = new Set(tl.steps.map((s) => frameOf(s.start)));
            const quarter = (q: number) => {
                const f = frameOf((tl.videoSec * q) / 4);
                return changes.has(f) ? f + 1 : f;
            };
            const moments = [...keyMoments(tl), ...[1, 2, 3].map((q) => at(`q${q}`, quarter(q)))];
            for (const height of [360, 720]) {
                await shoot(page, testInfo, project, String(height), height, ['conveyor'], moments);
            }
        });
    }
});
