// Opening a made project (src/workspace/open-made.ts): what it does with the page's two audio slots and what it says
// when something is wrong. The page's own side of it (its slots and its loader) is tested in the browser, in
// test/e2e/rhythm-make.spec.ts.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { codeOnly } from '../../scripts/lib/pdf-eval-check.mjs';
import type { LoadOutcome } from '../../src/project';
import { openMade, type SetDoor } from '../../src/workspace/open-made';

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
    const sources = ['src/workspace/open-made.ts', 'src/workspace/card-art.ts'].map((f) => [f, fs.readFileSync(f, 'utf8')] as const);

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
