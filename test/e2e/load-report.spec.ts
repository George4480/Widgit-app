// The report a project opens with (the owner's review of 18 December: "Show what was restored, what was repaired and
// what's missing"). This spec is the dialog itself (its name and parts, its keys, its colours, a long one on a phone),
// when the question about a board comes, and what it says of the songs held as a project opens. What each kind of
// file says is checked where that file is opened: reopen.spec.ts, package.spec.ts, migration.spec.ts and the known
// defects of row 12.

import fs from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { writePackage, type PackageAsset } from '../../src/project';
import { confirmDialog, hook, loadProject, openApp, openFile, reportOf } from './support/app';
import { ROOT, assetIdOfFile, fixtureFile, uploadFiles } from './support/fixtures';
import { contrastRatio, parseColour } from './support/colour';
import { appReloaded, savedText, sourceFilesOf } from './characterisation/c12-16-helpers';
import { loadAndWait, SAID, settle } from './migration/helpers';
import { expect, test } from './support/test';

/** A project as format 0.2.1 saves it (test/fixtures/formats/0.2.1): it names its board and songs by their content. */
const saved021 = (name: 'micro' | 'basic'): string =>
    fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.1', `${name}.json`), 'utf8');
const MICRO_SONGS = { vocal: 'song8-full-44k.wav', backing: 'song8-backing-44k.wav' };
const BASIC_SONGS = { vocal: 'song30-full-44k.wav', backing: 'song30-backing-44k.wav' };
const songFile = (name: string): string => fixtureFile(`audio/${name}`);
const MICRO_TITLE = 'Project "Micro" is open.';
/** The owner's words (19 December): "say 'Cue 2 is now untimed'", then why. */
const CUE_2_UNTIMED = 'Cue 2 is now untimed: its recorded timing could not be read.';
const unknownSection = (key: string) => `The file has a section this version does not know (${key}); it will not be kept if you save.`;

/**
 * Micro with cue 2's times written as text, as another tool might (they cannot be read, so the cue opens untimed),
 * and `sections` sections this version does not know, each said under Notes.
 */
function microToRepair(sections = 1): string {
    const file = JSON.parse(saved021('micro'));
    file.timings[1] = { id: 'o2', st: '2.5', et: '4', dir: '' };
    for (let i = 1; i <= sections; i++) file[`laterSection${i}`] = { from: 'a later version' };
    return JSON.stringify(file);
}

/** Micro's package with its board and the `others` given, and neither of its songs. */
async function microPackage(others: PackageAsset[] = []) {
    const pdf = new Uint8Array(fs.readFileSync(fixtureFile('boards/a4p-4x4.pdf')));
    const id = JSON.parse(saved021('micro')).pages[0].source.asset;
    const pkg = await writePackage({
        project: new TextEncoder().encode(saved021('micro')),
        assets: [{ id, kind: 'pdf', name: 'a4p-4x4.pdf', data: pdf }, ...others],
        extras: [],
    }, { created: '2026-12-19T00:00:00.000Z' });
    return { name: 'micro.seesong', mimeType: 'application/octet-stream', buffer: Buffer.from(pkg) };
}

/** Upload songs at the Upload step, as a teacher would, and wait until the app holds the last of them. */
async function holdSongs(page: Page, names: string[], last: { vocal?: string; backing?: string }): Promise<void> {
    await uploadFiles(page, names.map(songFile));
    await expect.poll(async () => {
        const held = await hook(page, 'getFiles');
        return (!last.vocal || held.vocal === last.vocal) && (!last.backing || held.backing === last.backing);
    }).toBe(true);
}

/** What a part of the open report lists, line by line. */
const linesOf = (dialog: Locator, heading: string) => dialog.getByRole('region', { name: heading, exact: true }).getByRole('listitem');

/** Wait until the dialog has finished coming in (it slides up), so its boxes are where they stay. */
const settled = (dialog: Locator) => dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));

test.describe('@C12 the report a project opens with', () => {
    test('is a dialog named by its title, with a region for each part, and keeps the keys until OK or Escape', async ({ page }) => {
        await openApp(page);
        const load = page.locator('#btn-global-load');
        const chooser = page.waitForEvent('filechooser');
        await load.click();
        await (await chooser).setFiles({ name: 'micro.json', mimeType: 'application/json', buffer: Buffer.from(microToRepair()) });

        const dialog = page.getByRole('dialog', { name: MICRO_TITLE });
        await expect(dialog).toBeVisible();
        await expect(dialog).toHaveAttribute('aria-modal', 'true');
        // Its parts in order, each a region named by its heading.
        await expect(dialog.locator('section h4')).toHaveText(['Restored', 'Repaired', 'Missing', 'Notes']);
        await expect(linesOf(dialog, 'Restored')).toHaveText(['4 cues, 3 of them timed.']);
        await expect(linesOf(dialog, 'Repaired')).toHaveText([CUE_2_UNTIMED]);
        await expect(linesOf(dialog, 'Missing')).toHaveText([SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(MICRO_SONGS)]);
        await expect(linesOf(dialog, 'Notes')).toHaveText([unknownSection('laterSection1')]);
        // The parts are its description too: a screen reader says them as it opens, not only that the project is open.
        await expect(dialog).toHaveAccessibleDescription([
            'Restored', '4 cues, 3 of them timed.', 'Repaired', CUE_2_UNTIMED,
            'Missing', SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(MICRO_SONGS), 'Notes', unknownSection('laterSection1'),
        ].join(' '));

        // OK has the focus, and it is the only control: Tab and Shift+Tab stay on it, never reaching the page behind,
        // which is held still meanwhile (src/ui/overlay-lock.ts).
        const ok = dialog.getByRole('button', { name: 'OK' });
        await expect(ok).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(ok).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(ok).toBeFocused();
        await expect(page.locator('html')).toHaveClass(/\boverlay-open\b/);

        // A click beside it, on the dimmed page, neither closes it nor reaches the page (the logo is under that spot).
        const url = page.url();
        await page.mouse.click(5, 5);
        await expect(dialog).toBeVisible();
        await expect(confirmDialog(page).overlay).toHaveCount(0);
        expect(page.url()).toBe(url);

        // Escape closes it, and the focus goes back to Load, where it was.
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(load).toBeFocused();
        await expect(page.locator('html')).not.toHaveClass(/\boverlay-open\b/);
    });

    test('its words are readable on its ground: 4.5:1 or more for the title, each heading, each line and OK', async ({ page }) => {
        await openApp(page);
        await loadProject(page, microToRepair(), 'micro.json');
        const dialog = page.locator('#load-report');
        await expect(dialog).toBeVisible();
        const read = await dialog.evaluate((el) => {
            const colour = (e: Element | null) => getComputedStyle(e!).color;
            const ok = el.querySelector('.warning-modal-buttons button')!;
            return {
                ground: getComputedStyle(el).backgroundColor,
                text: [
                    ['the title', colour(el.querySelector('#load-report-title'))],
                    ...[...el.querySelectorAll<HTMLElement>('section[data-part]')].flatMap((s) => [
                        [`${s.dataset.part}'s heading`, colour(s.querySelector('h4'))],
                        [`${s.dataset.part}'s lines`, colour(s.querySelector('li'))],
                    ]),
                ] as [string, string][],
                ok: { text: colour(ok), ground: getComputedStyle(ok).backgroundColor },
            };
        });
        const ground = parseColour(read.ground);
        expect(ground.a, 'the dialog is opaque, so its words are on its own colour').toBe(1);
        expect(read.text.map(([what]) => what)).toEqual([
            'the title', "restored's heading", "restored's lines", "repaired's heading", "repaired's lines",
            "missing's heading", "missing's lines", "notes's heading", "notes's lines",
        ]);
        for (const [what, fg] of read.text) {
            expect(contrastRatio(parseColour(fg), ground), `${what}: ${fg} on ${read.ground}`).toBeGreaterThanOrEqual(4.5);
        }
        const okGround = parseColour(read.ok.ground);
        expect(okGround.a, 'OK is opaque').toBe(1);
        expect(contrastRatio(parseColour(read.ok.text), okGround), `OK: ${read.ok.text} on ${read.ok.ground}`).toBeGreaterThanOrEqual(4.5);
    });

    test('a long one on a phone scrolls in its own box, with its title and OK in the window, and the keyboard reaches and scrolls it', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 640 });
        await openApp(page);
        await loadProject(page, microToRepair(12), 'micro.json');
        const dialog = page.getByRole('dialog', { name: MICRO_TITLE });
        await expect(dialog).toBeVisible();
        await expect(linesOf(dialog, 'Notes')).toHaveCount(12);
        await settled(dialog);

        // Too long for the window, so its parts scroll in a box of their own, a region named by the title...
        const box = dialog.getByRole('region', { name: MICRO_TITLE });
        const size = await box.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
        expect(size.scroll, 'more than the box shows').toBeGreaterThan(size.client);
        // ...while the dialog, its title and OK are all in the window, and OK is not cut off by the dialog's edge.
        const ok = dialog.getByRole('button', { name: 'OK' });
        const view = { x: 0, y: 0, width: 390, height: 640 };
        const whole = (await dialog.boundingBox())!;
        for (const [what, outer, inner] of [
            ['the dialog', view, whole],
            ['its title', whole, (await dialog.locator('#load-report-title').boundingBox())!],
            ['OK', whole, (await ok.boundingBox())!],
        ] as const) {
            expect(inner.x, `${what}'s left`).toBeGreaterThanOrEqual(outer.x);
            expect(inner.y, `${what}'s top`).toBeGreaterThanOrEqual(outer.y);
            expect(inner.x + inner.width, `${what}'s right`).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
            expect(inner.y + inner.height, `${what}'s bottom`).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
        }

        // The keyboard: Tab goes from OK to the box, whose page keys scroll it, and on round to OK again.
        await expect(ok).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(box).toBeFocused();
        await page.keyboard.press('PageDown');
        await expect.poll(() => box.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
        await page.keyboard.press('Tab');
        await expect(ok).toBeFocused();
        await ok.click();
        await expect(dialog).toHaveCount(0);
    });

    // A project saved before boards were named by content, opened with its board held: the report says the person will
    // be asked whether to use it, and the question comes once the report is closed, however it is closed. It once
    // came and went with Escape: the key that closed the report reached the question too, and answered it "Not now".
    for (const close of ['OK', 'Enter', 'Escape'] as const) {
        test(`the question about a board comes once it is closed with ${close}, and waits for its answer`, async ({ page }) => {
            await openApp(page);
            await uploadFiles(page, sourceFilesOf('micro'));
            await expect.poll(async () => (await hook(page, 'getFiles')).backing).not.toBeNull();
            // Every dialog as it comes and goes, in order.
            await page.evaluate(() => {
                const seen: string[] = [];
                (window as any).__dialogs = seen;
                new MutationObserver((records) => {
                    for (const r of records) {
                        for (const [sign, nodes] of [['+', r.addedNodes], ['-', r.removedNodes]] as const) {
                            nodes.forEach((n) => {
                                if (n instanceof HTMLElement && /^(load-report|warning-modal)-overlay$/.test(n.className)) seen.push(sign + n.className);
                            });
                        }
                    }
                }).observe(document.body, { childList: true });
            });
            await loadProject(page, savedText('micro'), 'micro.json');
            const dialog = page.getByRole('dialog', { name: MICRO_TITLE });
            await expect(linesOf(dialog, 'Missing')).toHaveText([SAID.picturesAsked(['a4p-4x4.pdf'])]);
            const ask = confirmDialog(page);
            await expect(ask.overlay, 'not asked while the report is open').toHaveCount(0);

            if (close === 'OK') await dialog.getByRole('button', { name: 'OK' }).click();
            else await page.keyboard.press(close); // OK has the focus, so Enter presses it
            await expect(ask.title).toHaveText('Use this board for the pictures?');
            // The key or click that closed the report did not answer the question as well: it is open, with the focus
            // on its safe answer, until the person answers it.
            await expect(ask.cancel).toHaveText('Not now');
            await expect(ask.cancel).toBeFocused();
            expect(await page.evaluate(() => (window as any).__dialogs)).toEqual([
                '+load-report-overlay', '-load-report-overlay', '+warning-modal-overlay',
            ]);
            await ask.cancel.click();
            await expect(ask.overlay).toHaveCount(0);
        });
    }
});

test.describe('@C12 what the report says of the songs held as a project opens', () => {
    test('a project opened without its audio, then one with a cue time that cannot be read: each names what is missing and what was repaired, and nothing of the one before', async ({ page }) => {
        // As the owner retested it: both once said "loaded successfully", naming neither the missing tracks nor the cue.
        await openApp(page);
        const said = await loadAndWait(page, saved021('basic'), { name: 'basic.json' });
        await settle(page);
        said.push(...await loadAndWait(page, microToRepair(0), { name: 'micro.json' }));
        expect(said).toEqual([
            reportOf('Basic', { missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(BASIC_SONGS)] }),
            reportOf('Micro', {
                repaired: [CUE_2_UNTIMED],
                missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(MICRO_SONGS)],
            }),
        ]);
    });

    test('the songs it says to add, added at the Upload step as it says, are back when the project is opened again', async ({ page }) => {
        await openApp(page);
        expect(await loadAndWait(page, saved021('micro'), { name: 'micro.json' })).toEqual([
            reportOf('Micro', { missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(MICRO_SONGS)] }),
        ]);
        // "To add them, reload See Song, add them at the Upload step, then open this project again."
        await page.reload();
        await appReloaded(page);
        await holdSongs(page, [MICRO_SONGS.vocal, MICRO_SONGS.backing], MICRO_SONGS);
        expect(await loadAndWait(page, saved021('micro'), { name: 'micro.json' })).toEqual([
            reportOf('Micro', {
                restored: [SAID.track('vocal', MICRO_SONGS.vocal), SAID.track('backing', MICRO_SONGS.backing)],
                missing: [SAID.picturesToDrop(['a4p-4x4.pdf'])],
            }),
        ]);
    });

    test('the project\'s own backing track alone is back, and only its vocal track is to add', async ({ page }) => {
        await openApp(page);
        await holdSongs(page, [MICRO_SONGS.backing], { backing: MICRO_SONGS.backing });
        expect(await loadAndWait(page, saved021('micro'), { name: 'micro.json' })).toEqual([
            reportOf('Micro', {
                restored: [SAID.track('backing', MICRO_SONGS.backing)],
                missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd({ vocal: MICRO_SONGS.vocal })],
            }),
        ]);
    });

    test('another project\'s songs, still held, are not counted as back: its own are to add, and the cues and a Backing Video may not line up', async ({ page }) => {
        await openApp(page);
        await holdSongs(page, [BASIC_SONGS.vocal, BASIC_SONGS.backing], BASIC_SONGS);
        // Basic, opened with its own songs: they are back.
        expect(await loadAndWait(page, saved021('basic'), { name: 'basic.json' })).toEqual([
            reportOf('Basic', {
                restored: [SAID.track('vocal', BASIC_SONGS.vocal), SAID.track('backing', BASIC_SONGS.backing)],
                missing: [SAID.picturesToDrop(['a4p-4x4.pdf'])],
            }),
        ]);
        await settle(page);
        // Then Micro, in the same session: Basic's songs play, but they are not Micro's.
        expect(await loadAndWait(page, saved021('micro'), { name: 'micro.json' })).toEqual([
            reportOf('Micro', {
                missing: [
                    SAID.picturesToDrop(['a4p-4x4.pdf']),
                    SAID.tracksToAdd(MICRO_SONGS),
                    SAID.otherRecording(MICRO_SONGS.vocal),
                    `The backing track loaded now ("${BASIC_SONGS.backing}") is not this project's, so a Backing Video made with it may not line up with the cues.`,
                ],
            }),
        ]);
    });

    test('a package without its songs takes the project\'s own songs held, and says they are back', async ({ page }) => {
        await openApp(page);
        await holdSongs(page, [MICRO_SONGS.vocal, MICRO_SONGS.backing], MICRO_SONGS);
        expect(await openFile(page, await microPackage())).toEqual([
            reportOf('Micro', {
                restored: [SAID.picturesFrom(['a4p-4x4.pdf']), SAID.track('vocal', MICRO_SONGS.vocal), SAID.track('backing', MICRO_SONGS.backing)],
            }),
        ]);
        const held = await hook(page, 'getFiles');
        expect([held.vocal, held.backing]).toEqual([MICRO_SONGS.vocal, MICRO_SONGS.backing]);
    });

    test('a file in a package that the project does not use is left out, and said', async ({ page }) => {
        await openApp(page);
        const other = songFile(BASIC_SONGS.vocal);
        const extra: PackageAsset = { id: assetIdOfFile(other), kind: 'audio', name: 'another song.wav', data: new Uint8Array(fs.readFileSync(other)) };
        expect(await openFile(page, await microPackage([extra]))).toEqual([
            reportOf('Micro', {
                restored: [SAID.picturesFrom(['a4p-4x4.pdf'])],
                missing: [SAID.tracksToAdd(MICRO_SONGS)],
                notes: ['One file in the package that the project does not use was left out.'],
            }),
        ]);
        // It was not taken as a song.
        const held = await hook(page, 'getFiles');
        expect([held.vocal, held.backing]).toEqual([null, null]);
    });
});
