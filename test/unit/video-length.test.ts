// How long a video will be and where its sound ends, in the page's words (src/runtime/video-length.ts). The owner,
// 22 December 2026: "Make the time and audio tail explicit. Do not invent audio or silently truncate the performance."
// What the Result view shows and what an export then makes are in test/e2e/export.spec.ts.
import { describe, expect, it } from 'vitest';
import { lengthWords, PREVIEW_STOPS, secondsWords, versionLength } from '../../src/runtime/video-length';

describe('one version\'s video', () => {
    it('is as long as its sound or its pictures, whichever is longer', () => {
        expect(versionLength('Full video', 30, 19.5)).toEqual({ name: 'Full video', videoSec: 30, soundSec: 30 });
        expect(versionLength('Full video', 30, 35.5)).toEqual({ name: 'Full video', videoSec: 35.5, soundSec: 30 });
        expect(versionLength('Full video', 30, 30)).toEqual({ name: 'Full video', videoSec: 30, soundSec: 30 });
        // A Backing video keeps its own name and its own sound.
        expect(versionLength('Backing video', 22, 19.5)).toEqual({ name: 'Backing video', videoSec: 22, soundSec: 22 });
    });
});

describe('a length in words', () => {
    it('is told to a tenth of a second, with no tenth where there is none', () => {
        expect(secondsWords(30)).toBe('30 s');
        expect(secondsWords(35.5)).toBe('35.5 s');
        expect(secondsWords(8.04)).toBe('8 s');
        expect(secondsWords(8.05)).toBe('8.1 s');
        expect(secondsWords(0)).toBe('0 s');
        expect(secondsWords(0.44)).toBe('0.4 s');
        expect(secondsWords(59.94)).toBe('59.9 s');
    });

    it('is told in minutes and seconds from a minute on', () => {
        expect(secondsWords(60)).toBe('1 min');
        expect(secondsWords(59.96)).toBe('1 min');
        expect(secondsWords(65)).toBe('1 min 5 s');
        expect(secondsWords(192.5)).toBe('3 min 12.5 s');
        expect(secondsWords(180)).toBe('3 min');
        expect(secondsWords(600.3)).toBe('10 min 0.3 s');
    });

    it('is never less than nothing', () => {
        expect(secondsWords(-3)).toBe('0 s');
    });
});

describe('the page\'s words for the videos on offer', () => {
    const full = (sound: number, pictures: number) => versionLength('Full video', sound, pictures);
    const backing = (sound: number, pictures: number) => versionLength('Backing video', sound, pictures);
    const NONE = { tail: '', more: '' };

    it('say one length, and nothing of the sound, where the song lasts as long as the pictures', () => {
        expect(lengthWords([full(30, 19.5), backing(30, 19.5)])).toEqual({ length: 'Video: 30 s', ...NONE });
        expect(lengthWords([full(192.5, 180)])).toEqual({ length: 'Video: 3 min 12.5 s', ...NONE });
    });

    it('say where the sound ends, and for how long the pictures go on, where they go on after it', () => {
        expect(lengthWords([full(30, 35.5), backing(30, 35.5)])).toEqual({
            length: 'Video: 35.5 s',
            tail: 'Sound ends at 30 s, then 5.5 s of pictures only.',
            more: 'The preview stops where the sound ends; the video shows the rest.',
        });
        // A tail of half a second is said too.
        expect(lengthWords([full(8, 8.5)]).tail).toBe('Sound ends at 8 s, then 0.5 s of pictures only.');
        expect(lengthWords([full(125, 192.5)]).tail).toBe('Sound ends at 2 min 5 s, then 1 min 7.5 s of pictures only.');
    });

    it('are short: they sit under the Quality buttons, in two lines at most where there is one sound to speak of', () => {
        expect(lengthWords([full(30, 35.5)]).tail.length).toBeLessThanOrEqual(48);
        expect(lengthWords([full(30, 35.5)]).length.length).toBeLessThanOrEqual(16);
    });

    it('say that the preview stops with the sound only where there is something after it', () => {
        expect(PREVIEW_STOPS).toBe('The preview stops where the sound ends; the video shows the rest.');
        expect(lengthWords([full(30, 35.5)]).more).toBe(PREVIEW_STOPS);
        expect(lengthWords([full(30, 19.5)]).more).toBe('');
    });

    it('say nothing of a tail under a twentieth of a second: the page tells tenths', () => {
        expect(lengthWords([full(30, 30.04)])).toEqual({ length: 'Video: 30 s', ...NONE });
        expect(lengthWords([full(30, 30.06)]).tail).toBe('Sound ends at 30 s, then 0.1 s of pictures only.');
        // The two are rounded as they are told, so what is said adds up: 29.96 is "30 s", and 30.04 is "30 s".
        expect(lengthWords([full(29.96, 30.04)])).toEqual({ length: 'Video: 30 s', ...NONE });
        // And 35.46 less 29.96 is told as 35.5 less 30: 5.5, not 5.6.
        expect(lengthWords([full(29.96, 35.46)]).tail).toBe('Sound ends at 30 s, then 5.5 s of pictures only.');
    });

    it('name each video where their lengths differ', () => {
        // The backing track is a second longer than the full track, and both outlast the pictures.
        expect(lengthWords([full(30, 19.5), backing(31, 19.5)])).toEqual({ length: 'Full video: 30 s · Backing video: 31 s', ...NONE });
        // One of three that differs is enough: the other two being alike does not make one length of them.
        expect(lengthWords([full(30, 19.5), backing(31, 19.5), versionLength('Reduced vocal video', 30, 19.5)]).length)
            .toBe('Full video: 30 s · Backing video: 31 s · Reduced vocal video: 30 s');
    });

    it('say one length for videos that differ by less than the page tells', () => {
        // Two tracks two hundredths of a second apart: both are "30 s", and saying each by name would say nothing.
        expect(lengthWords([full(30, 19.5), backing(30.02, 19.5)])).toEqual({ length: 'Video: 30 s', ...NONE });
        expect(lengthWords([full(30, 35.5), backing(30.02, 35.5)])).toMatchObject({ length: 'Video: 35.5 s', tail: 'Sound ends at 30 s, then 5.5 s of pictures only.' });
    });

    it('name each video whose sound ends before it, where the sounds end at different times', () => {
        expect(lengthWords([full(30, 35.5), backing(31, 35.5)])).toMatchObject({
            length: 'Video: 35.5 s',
            tail: 'Full video: sound ends at 30 s, then 5.5 s of pictures only. Backing video: sound ends at 31 s, then 4.5 s of pictures only.',
        });
        // Only the one that has a tail is spoken of.
        expect(lengthWords([full(30, 30.5), backing(31, 30.5)])).toMatchObject({
            length: 'Full video: 30.5 s · Backing video: 31 s',
            tail: 'Full video: sound ends at 30 s, then 0.5 s of pictures only.',
        });
    });

    it('take a third video the same way', () => {
        const reduced = versionLength('Reduced vocal video', 31, 35.5);
        expect(lengthWords([full(30, 35.5), backing(31, 35.5), reduced]).tail).toBe(
            'Full video: sound ends at 30 s, then 5.5 s of pictures only. Backing video: sound ends at 31 s, then 4.5 s of pictures only. '
            + 'Reduced vocal video: sound ends at 31 s, then 4.5 s of pictures only.');
        expect(lengthWords([full(30, 35.5), backing(30, 35.5), versionLength('Reduced vocal video', 30, 35.5)])).toMatchObject({
            length: 'Video: 35.5 s', tail: 'Sound ends at 30 s, then 5.5 s of pictures only.',
        });
        // Two of three ending together is not all of them: the shorter backing track's video is named with the rest.
        expect(lengthWords([full(31, 35.5), backing(30, 35.5), versionLength('Reduced vocal video', 31, 35.5)]).tail).toBe(
            'Full video: sound ends at 31 s, then 4.5 s of pictures only. Backing video: sound ends at 30 s, then 5.5 s of pictures only. '
            + 'Reduced vocal video: sound ends at 31 s, then 4.5 s of pictures only.');
    });

    it('say nothing where no video is on offer', () => {
        expect(lengthWords([])).toEqual({ length: '', ...NONE });
    });
});
