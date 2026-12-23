// src/runtime/export-failure.ts: what the person is told when a video cannot be made, or stops partway (slice B3,
// criterion B3.5). Each failure is named where it happens; these tests check that each name gives its own message,
// that every message says what to try and, once the export has begun, that no video was saved, and that a failure
// named nowhere still says something a teacher can act on, with the browser's words for whoever helps. The browser
// tests make each failure happen in the app (export-recovery.spec.ts and known-defects/result-exports.spec.ts, with
// support/export-faults.ts).

import { describe, expect, it } from 'vitest';
import { ExportFailure, exportMessage, failureKind, type ExportFailureKind } from '../../src/runtime/export-failure';
import { NO_RECORDER, NO_SOUND, RecorderUnavailable } from '../../src/runtime/recorder';
import { REDUCED_REFUSALS, refusalWords } from '../../src/audio/versions';

const KINDS: ExportFailureKind[] = [
    'no-song', 'no-stage', 'nothing', 'decode', 'not-mixed', 'no-sound', 'unsupported', 'stopped', 'hidden', 'storage', 'handover', 'unknown',
];

describe('failureKind', () => {
    it('reads the name a failure was given where it happened', () => {
        for (const kind of KINDS) expect(failureKind(new ExportFailure(kind, new Error('x')))).toBe(kind);
    });

    it('tells the recorder module\'s two failures apart: no recorder, or no sound', () => {
        expect(failureKind(new RecorderUnavailable(['video/webm: not offered']))).toBe('unsupported');
        expect(failureKind(new RecorderUnavailable(['the sound would not start'], NO_SOUND))).toBe('no-sound');
        expect(new RecorderUnavailable([]).message).toBe(NO_RECORDER);
    });

    it('calls anything else unknown, whatever the browser called it', () => {
        expect(failureKind(new DOMException('Encoding failed', 'EncodingError'))).toBe('unknown');
        expect(failureKind(new TypeError('x is undefined'))).toBe('unknown');
        expect(failureKind('a string')).toBe('unknown');
        expect(failureKind(undefined)).toBe('unknown');
    });
});

describe('ExportFailure', () => {
    it('keeps what the browser threw, and says both in its own message, for the console', () => {
        const cause = new DOMException('Unable to decode audio data', 'EncodingError');
        const failure = new ExportFailure('decode', cause);
        expect(failure.cause).toBe(cause);
        expect(failure.message).toBe('decode: Unable to decode audio data');
        expect(failure.name).toBe('ExportFailure');
        expect(new ExportFailure('hidden').message).toBe('hidden');
    });
});

describe('exportMessage', () => {
    it('gives each failure its own title and its own words', () => {
        const titles = KINDS.map((k) => exportMessage(new ExportFailure(k)).title);
        expect(new Set(titles).size, titles.join(' | ')).toBe(KINDS.length);
    });

    it('says, for every failure, what happened and what to try, in whole sentences', () => {
        for (const kind of KINDS) {
            for (const asked of [{}, { videos: 3 }, { continuous: true }]) {
                const m = exportMessage(new ExportFailure(kind), asked);
                for (const part of [m.happened, m.tryThis]) {
                    expect(part, `${kind} ${JSON.stringify(asked)}`).toMatch(/^[A-Z].*\.$/s);
                    expect(part).not.toMatch(/undefined|null|\$\{|\s{2}|\s[.,]/);
                }
                expect(m.title, kind).toMatch(/^[A-Z][^.]*[^.\s]$/);
            }
        }
    });

    it('says that no video was saved, wherever the export had begun', () => {
        for (const kind of ['decode', 'no-sound', 'unsupported', 'stopped', 'hidden', 'storage', 'handover', 'unknown'] as const) {
            for (const asked of [{}, { videos: 3 }, { continuous: true }]) {
                expect(exportMessage(new ExportFailure(kind), asked).happened, `${kind} ${JSON.stringify(asked)}`)
                    .toMatch(/no video was saved|none was saved|it was not saved/);
            }
        }
    });

    it('says why a Reduced vocal is not made, in the words its panel uses, and that the other two videos still can be', () => {
        expect(REDUCED_REFUSALS).toEqual(['one-track', 'checking', 'unchecked', 'incompatible', 'partial', 'not-lined-up', 'unsure']);
        expect(new Set(REDUCED_REFUSALS.map(refusalWords)).size, 'each has its own words').toBe(7);
        for (const why of REDUCED_REFUSALS) {
            expect(exportMessage(new ExportFailure('not-mixed', why))).toEqual({
                title: 'The Reduced vocal video cannot be made',
                happened: refusalWords(why),
                tryThis: 'The Full video and the Backing video can still be made as they are.',
            });
        }
        // A project that has none, and a failure that does not say why.
        for (const e of [new ExportFailure('not-mixed', 'not-made'), new ExportFailure('not-mixed'), new ExportFailure('not-mixed', new Error('x')), new ExportFailure('not-mixed', 'something else')]) {
            expect(exportMessage(e).happened).toBe('No Reduced vocal has been made for this project.');
        }
    });

    it('tells a hidden page to keep See Song in front', () => {
        expect(exportMessage(new ExportFailure('hidden'))).toEqual({
            title: 'The video stopped when See Song was hidden',
            happened: 'See Song was hidden while the video recorded, and a hidden page stops drawing, so the recording was stopped and no video was saved.',
            tryThis: 'Make the video again, and keep See Song in front until it finishes.',
        });
    });

    it('says the file was not saved where the browser did not take it, one video or several', () => {
        expect(exportMessage(new ExportFailure('handover'))).toEqual({
            title: 'The video was not saved',
            happened: 'The video was made, but the browser did not take the file, so it was not saved.',
            tryThis: 'Make the video again. If it is still not saved, check that the browser lets this page download files.',
        });
        const several = exportMessage(new ExportFailure('handover'), { videos: 3 });
        expect(several.title).toBe('The videos were not saved');
        expect(several.happened).toBe('The videos were made, but the browser did not take the file, so it was not saved.');
    });

    it('says the song could not be read, and how to bring it back', () => {
        const m = exportMessage(new ExportFailure('decode', new DOMException('Unable to decode audio data', 'EncodingError')));
        expect(m.title).toBe('The song could not be read');
        expect(m.tryThis).toContain('Add the song again on the Upload step');
        expect(m.happened, 'the browser\'s words are not the person\'s').not.toContain('Unable to decode');
    });

    it('offers the practice videos where the continuous video cannot be recorded, since they need no recorder', () => {
        const continuous = exportMessage(new RecorderUnavailable(['this browser has no MediaRecorder']), { continuous: true });
        expect(continuous).toEqual({
            title: 'This browser cannot record the video',
            happened: 'The continuous video can only be recorded as it plays, and this browser cannot record a video, so no video was saved.',
            tryThis: 'Use Export practice videos instead, which makes one video for each stage, or make this video in Chrome or Edge.',
        });
        expect(exportMessage(new RecorderUnavailable([], NO_SOUND), { continuous: true }).tryThis)
            .toBe('Use Export practice videos instead, which makes one video for each stage, or check that the computer can play sound and try again.');
        // A Full or Backing video only fails so where the browser cannot make it frame by frame either.
        const full = exportMessage(new RecorderUnavailable(['this browser has no MediaRecorder']));
        expect(full.title).toBe('This browser cannot make the video');
        expect(full.happened).toBe('This browser can neither record the video as it plays nor make it frame by frame, so no video was saved.');
        expect(full.tryThis).not.toContain('practice videos');
        expect(exportMessage(new RecorderUnavailable([]), { videos: 3 }).happened)
            .toBe('This browser can neither record the videos as they play nor make them frame by frame, so no video was saved.');
    });

    it('speaks of the videos where an export makes several', () => {
        expect(exportMessage(new ExportFailure('hidden'), { videos: 2 }).happened).toContain('hidden while the videos recorded');
        expect(exportMessage(new ExportFailure('storage'), { videos: 2 }).happened).toContain('could not pack them into one ZIP file');
    });

    it('passes on the browser\'s words for a failure the app did not foresee, and still says what to try', () => {
        const m = exportMessage(new TypeError('Cannot read properties of undefined (reading \'width\')'));
        expect(m).toEqual({
            title: 'The video could not be made',
            happened: 'Something went wrong while making the video (the browser said: Cannot read properties of undefined (reading \'width\')), so no video was saved.',
            tryThis: 'Make the video again. If it fails again, save the project, reload See Song and try once more.',
        });
        expect(exportMessage(new ExportFailure('unknown')).happened).toBe('Something went wrong while making the video, so no video was saved.');
        expect(exportMessage(undefined).happened).toBe('Something went wrong while making the video, so no video was saved.');
        expect(exportMessage(new ExportFailure('unknown', '  disk  ')).happened).toContain('(the browser said: disk)');
    });
});
