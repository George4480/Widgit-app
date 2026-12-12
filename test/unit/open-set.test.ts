// Opening a Rhythm set (src/workspace/open-set.ts): the pictures it asks for, what it hands the page, what it does
// with the page's two audio slots, and what it says when something is wrong. The page's own side of it (its
// slots, its loader, its Upload view) is tested in the browser, in test/e2e/rhythm.spec.ts.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { codeOnly } from '../../scripts/lib/pdf-eval-check.mjs';
import type { LoadOutcome } from '../../src/project';
import { CARD_SETS } from '../../src/teach/cards';
import { cardsUsedBy, RHYTHM_SETS } from '../../src/teach/catalogue';
import { CARD_FILES } from '../../src/workspace/card-art';
import { openMade, openSet, type FetchBytes, type SetDoor } from '../../src/workspace/open-set';

/** The real card files, read from disk by the address the build would serve them at. */
const fromDisk: FetchBytes = async (url) => new Uint8Array(fs.readFileSync(path.join(process.cwd(), url.replace(/\?.*$/, ''))));

/**
 * A stand-in for the page: two audio slots, a loader that answers what it is told to, and a record of what it was
 * asked and what the slots held while it loaded.
 */
function page(settled: { outcome?: LoadOutcome; dropped?: boolean; throws?: boolean; meanwhile?: (files: SetDoor['files']) => void } = {}, before: { vocal?: File; backing?: File } = {}) {
    const files = { audioVocal: before.vocal ?? null, audioBacking: before.backing ?? null } as SetDoor['files'];
    const calls = { held: [] as string[], loaded: [] as unknown[], refreshed: 0, slotsDuringLoad: [] as (string | null)[], busy: [] as (string | null)[] };
    const door: SetDoor = {
        files,
        hold: (file) => { calls.held.push(file.name); },
        refresh: () => { calls.refreshed++; },
        busy: (message) => { calls.busy.push(message); },
        async load(project) {
            calls.loaded.push(project);
            calls.slotsDuringLoad.push(files.audioVocal?.name ?? null, files.audioBacking?.name ?? null);
            settled.meanwhile?.(files);      // what a person does while the project is being built
            if (settled.throws) throw new Error('boom');
            return { outcome: settled.outcome ?? { ok: true, model: {} as never, issues: [], from: '0.2.0' }, dropped: settled.dropped ?? false };
        },
    };
    return { door, files, calls };
}
const refusal: LoadOutcome = { ok: false, stage: 'validate', issues: [{ level: 'error', code: 'x', path: '', message: 'The file has no pages.' }] };
const file = (name: string) => new File([new Uint8Array(8)], name, { type: 'audio/wav' });

/** A JPEG's width and height, from its frame header. */
function jpegSize(bytes: Uint8Array): { w: number; h: number } {
    let at = 2;
    while (at + 9 < bytes.length) {
        const marker = bytes[at + 1];
        if (bytes[at] === 0xff && (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)) return { h: (bytes[at + 5] << 8) | bytes[at + 6], w: (bytes[at + 7] << 8) | bytes[at + 8] };
        at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    }
    throw new Error('no frame header');
}

describe('the card pictures', () => {
    it('are listed for every card of every card set, each a real JPEG on disk', async () => {
        const ids = CARD_SETS.flatMap((set) => Object.values(set.cards).map((c) => c.id));
        expect(ids.length).toBeGreaterThanOrEqual(5);
        for (const id of ids) {
            expect(CARD_FILES[id], id).toBeDefined();
            const bytes = await fromDisk(CARD_FILES[id].url);
            expect(bytes.length, id).toBeGreaterThan(10_000);
            expect([...bytes.slice(0, 3)], id).toEqual([0xff, 0xd8, 0xff]);
            // 1024 px: the biggest draw (a 1080p Spotlight, about 990 px) is never stretched by more than a few per cent.
            expect(jpegSize(bytes), `${id}: a square, 1024 px a side`).toEqual({ w: 1024, h: 1024 });
        }
        expect(Object.keys(CARD_FILES).sort()).toEqual([...new Set(ids)].sort());
    });
});

describe('openSet', () => {
    it('makes each set from the real card files, puts its two tracks in the two slots while the project loads, and hands the loader its project', async () => {
        for (const info of RHYTHM_SETS) {
            const { door, files, calls } = page();
            expect(await openSet(info.id, door, fromDisk), info.id).toEqual({ ok: true });
            expect(calls.loaded, info.id).toHaveLength(1);
            expect(calls.loaded[0], info.id).toMatchObject({ app: 'See Song', version: '0.2.0', songTitle: info.title, currentView: 'result-view' });
            expect(calls.slotsDuringLoad, 'the slots hold the tracks as the loader builds the project').toEqual([`${info.id}-full.wav`, `${info.id}-backing.wav`]);
            expect(files.audioVocal!.name).toBe(`${info.id}-full.wav`);
            expect(files.audioBacking!.name).toBe(`${info.id}-backing.wav`);
            expect(files.audioVocal!.type).toBe('audio/wav');
            expect(files.audioVocal!.size).toBe(files.audioBacking!.size);
            expect(files.audioVocal!.size).toBeGreaterThan(400_000);
            const head = new Uint8Array(await files.audioVocal!.slice(0, 12).arrayBuffer());
            expect(String.fromCharCode(...head.slice(0, 4)) + String.fromCharCode(...head.slice(8, 12))).toBe('RIFFWAVE');
            expect(calls.held, 'both tracks are named by their content').toEqual([`${info.id}-full.wav`, `${info.id}-backing.wav`]);
            expect(calls.refreshed, 'the Upload view is drawn again').toBe(1);
            expect(calls.busy, 'the loading message is shown, and the opened project takes its place by itself').toEqual([`Opening "${info.title}"...`]);
        }
    });

    it('asks for the pictures a set uses and no others', async () => {
        for (const info of RHYTHM_SETS) {
            const asked: string[] = [];
            await openSet(info.id, page().door, async (url) => { asked.push(url); return fromDisk(url); });
            expect(asked.sort(), info.id).toEqual(cardsUsedBy(info).map((c) => CARD_FILES[c.id].url).sort());
        }
    });

    it('says there is no such set, and touches nothing, for a name it does not know', async () => {
        const { door, calls, files } = page();
        const fetchBytes = vi.fn(fromDisk);
        expect(await openSet('no-such-set', door, fetchBytes)).toEqual({ ok: false, message: 'There is no Rhythm set called "no-such-set".' });
        expect(fetchBytes).not.toHaveBeenCalled();
        expect(calls.loaded).toEqual([]);
        expect(calls.refreshed).toBe(0);
        expect(calls.busy, 'no loading view for a name nobody knows').toEqual([]);
        expect([files.audioVocal, files.audioBacking]).toEqual([null, null]);
    });

    it('cuts a long or odd name from the address before it is shown', async () => {
        const long = (await openSet(`${'x'.repeat(200)}\u0007\n`, page().door, fromDisk)) as { message: string };
        expect(long.message.length).toBeLessThan(100);
        expect(long.message).toContain('...');
        const odd = (await openSet('a\u0000b\nc', page().door, fromDisk)) as { message: string };
        expect(odd.message).toBe('There is no Rhythm set called "a b c".');
    });

    it('says the set was not opened, and which, if a picture cannot be fetched, and holds nothing', async () => {
        const { door, calls, files } = page();
        const result = (await openSet('meet-the-fruits', door, async () => { throw new Error('network down'); })) as { ok: false; message: string };
        expect(result.ok).toBe(false);
        expect(result.message).toContain('"Meet the fruits"');
        expect(result.message).toContain('not opened');
        expect(result.message, 'it tells a person how to try again (the address still names the set)').toContain('reload the page');
        expect(calls.loaded).toEqual([]);
        expect(calls.busy, 'the Upload view comes back').toEqual(['Opening "Meet the fruits"...', null]);
        expect([files.audioVocal, files.audioBacking]).toEqual([null, null]);
    });

    it('says what is wrong if a picture is not the JPEG it should be', async () => {
        const { door, calls } = page();
        const result = (await openSet('meet-the-fruits', door, async () => Uint8Array.from([1, 2, 3, 4, 5, 6]))) as { ok: false; message: string };
        expect(result.ok).toBe(false);
        expect(result.message).toMatch(/could not be made/);
        expect(calls.loaded).toEqual([]);
        expect(calls.busy.at(-1)).toBeNull();
    });

    it('brings the Upload view back, and says why, if the page cannot open what it made', async () => {
        const { door, calls } = page({ outcome: refusal });
        const result = (await openSet('meet-the-fruits', door, fromDisk)) as { ok: false; message: string };
        expect(result.message).toBe('The set could not be opened: The file has no pages.');
        expect(calls.busy).toEqual(['Opening "Meet the fruits"...', null]);
    });
});

describe('openMade: when the page cannot open the project', () => {
    const tracks = () => ({ full: file('s-full.wav'), backing: file('s-backing.wav') });

    it('puts back whatever the slots held before, and says why, if the loader refuses', async () => {
        const vocal = file('mine-vocal.wav'), backing = file('mine-backing.wav');
        const { door, files, calls } = page({ outcome: refusal }, { vocal, backing });
        const result = await openMade(door, { any: 'project' }, tracks());
        expect(result).toEqual({ ok: false, message: 'The set could not be opened: The file has no pages.' });
        expect(files.audioVocal).toBe(vocal);
        expect(files.audioBacking).toBe(backing);
        expect(calls.refreshed).toBe(1);
    });

    it('puts the slots back, empty as they were, when nothing was there', async () => {
        const { door, files } = page({ outcome: refusal });
        await openMade(door, {}, tracks());
        expect([files.audioVocal, files.audioBacking]).toEqual([null, null]);
    });

    it('puts them back and says so if the loader throws', async () => {
        const vocal = file('mine-vocal.wav');
        const { door, files } = page({ throws: true }, { vocal });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        expect(await openMade(door, {}, tracks())).toEqual({ ok: false, message: 'The set could not be opened.' });
        expect(files.audioVocal).toBe(vocal);
        expect(files.audioBacking).toBeNull();
        vi.restoreAllMocks();
    });

    it('says nothing, and puts the slots back, if a project the person chose after this one opened first', async () => {
        const vocal = file('mine-vocal.wav');
        const { door, files } = page({ dropped: true }, { vocal });
        expect(await openMade(door, {}, tracks())).toEqual({ ok: false, message: '' });
        expect(files.audioVocal).toBe(vocal);
        expect(files.audioBacking).toBeNull();
    });

    it('leaves a song the person chose while the project was being built where it is, and puts back only what is still its own', async () => {
        const chosen = file('chosen-meanwhile.wav');
        const { door, files } = page({ outcome: refusal, meanwhile: (slots) => { slots.audioVocal = chosen; } }, { backing: file('mine-backing.wav') });
        const result = (await openMade(door, {}, tracks())) as { ok: false; message: string };
        expect(result.ok).toBe(false);
        expect(files.audioVocal, 'the person\'s own choice is not undone').toBe(chosen);
        expect(files.audioBacking?.name, 'the slot the set still held goes back').toBe('mine-backing.wav');
    });

    it('keeps the tracks where they are when the project opens', async () => {
        const { door, files } = page();
        const t = tracks();
        expect(await openMade(door, {}, t)).toEqual({ ok: true });
        expect(files.audioVocal).toBe(t.full);
        expect(files.audioBacking).toBe(t.backing);
    });
});

describe('the opener reaches the page only through its door', () => {
    const sources = ['src/workspace/open-set.ts', 'src/workspace/card-art.ts'].map((f) => [f, fs.readFileSync(f, 'utf8')] as const);

    it('names no file input, drop zone or page global, and does not call the Upload view\'s own code', () => {
        for (const [file, text] of sources) {
            const code = codeOnly(text);
            for (const name of ['handleFiles', 'document', 'window', 'getElementById', 'querySelector', 'FileReader', 'DataTransfer', 'HTMLInputElement', 'localStorage', 'alert']) {
                expect(new RegExp(`(?<![\\w$.])${name}\\b`).test(code), `${name} in ${file}`).toBe(false);
            }
            const uncommented = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
            for (const id of ['input-global-load', 'unified-drop-zone', 'input-song-title', 'upload-view']) expect(uncommented.includes(id), `${id} in ${file}`).toBe(false);
        }
    });

    it('imports nothing from index.tsx, the page\'s ui or its test hook', () => {
        for (const [file, text] of sources) {
            for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
                expect(m[1], `${file} imports ${m[1]}`).not.toMatch(/(?:^|\/)index(?:\.tsx)?$|\/ui\/|\/testing\//);
            }
        }
    });
});
