// A Pitch board (src/teach/compile-board.ts with area 'pitch'): each bell card is one note of the scale held for the
// number of beats the teacher chose for it, timed from a tempo, sounding as a bell at its pitch.
import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE } from '../../src/audio/synth';
import { WAV_HEADER_BYTES } from '../../src/audio/wav.mjs';
import { KEYS, frequencyOf, frequencyOfMidi, isKey, keyName, midiOf, scalePointOf } from '../../src/music/pitch';
import { defaultGrid, defaultScaffold, defaultStyle } from '../../src/project';
import { lanesStart } from '../../src/teach/board-lanes';
import { staveKeyFor } from '../../src/teach/board-stave';
import { BoardError, compileBoard, type BoardPage } from '../../src/teach/compile-board';
import { BELL_CARDS, noteKey } from '../../src/teach/pitch-cards';
import { CARD_NOTES, CARD_PITCHES, HAND_RESOURCES, NOTATION_RESOURCES, PITCH_RESOURCES, PITCH_CARD_RESOURCES } from '../../src/teach/resource-sets';

const PIC = 'data:image/jpeg;base64,/9j/4AAQ';
const T = (x: number, card: string, beats?: number) => ({ x, y: 0, width: 150, height: 150, picture: `${PIC}${card}${beats ?? ''}`, card, ...(beats === undefined ? {} : { beats }) });
const page = (...tiles: ReturnType<typeof T>[]): BoardPage => ({ width: 794, height: 1123, tiles });
const board = (pages: BoardPage[], over: Partial<Parameters<typeof compileBoard>[0]> = {}) => compileBoard({ title: 'My Pitch board', area: 'pitch', pages, tempo: 60, ...over });

const samples = (wav: Uint8Array): Float64Array => {
    const v = new DataView(wav.buffer, wav.byteOffset);
    const out = new Float64Array(Math.floor((wav.length - WAV_HEADER_BYTES) / 2));
    for (let i = 0; i < out.length; i++) out[i] = v.getInt16(WAV_HEADER_BYTES + i * 2, true) / 32768;
    return out;
};
/** The strength of one frequency in a stretch of samples (the Goertzel algorithm). */
function strength(x: Float64Array, from: number, to: number, hz: number): number {
    const w = (2 * Math.PI * hz) / SAMPLE_RATE, coeff = 2 * Math.cos(w);
    let s1 = 0, s2 = 0;
    for (let i = Math.floor(from * SAMPLE_RATE); i < Math.floor(to * SAMPLE_RATE); i++) { const s = x[i] + coeff * s1 - s2; s2 = s1; s1 = s; }
    return Math.sqrt(s1 * s1 + s2 * s2 - coeff * s1 * s2);
}

describe('the Pitch cards and their notes', () => {
    it('each card is named for the note it is, and the table agrees with the card set', () => {
        expect(PITCH_RESOURCES.cards.map((c) => c.id)).toEqual(['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high']);
        // The scale points (bells and hand signs) are in CARD_NOTES; the written pitches (stave and pitch cards) in CARD_PITCHES.
        expect(Object.keys(CARD_NOTES).sort()).toEqual([...PITCH_RESOURCES.cards, ...HAND_RESOURCES.cards].map((c) => c.id).sort());
        expect(Object.keys(CARD_PITCHES).sort()).toEqual([...NOTATION_RESOURCES.cards, ...PITCH_CARD_RESOURCES.cards].map((c) => c.id).sort());
        for (const card of PITCH_RESOURCES.cards) {
            const note = CARD_NOTES[card.id];
            expect(BELL_CARDS.cards[noteKey(note)]?.id, card.id).toBe(card.id);
        }
    });
});

describe('the hand-sign cards', () => {
    it('are the same notes as the bells: the same pitch from either card, and the hand sign for the high do an octave up', () => {
        const pitchOf = (card: string) => {
            const made = board([page(T(0, card, 1))]), full = samples(made.full);
            const candidates = [1, 2, 3, 4, 5, 6, 7].flatMap((degree) => [0, 1].map((octave) => ({ degree, octave, hz: frequencyOf({ tonic: 60 }, { degree, octave })! })));
            return candidates.map((c) => ({ ...c, s: strength(full, 4.05, 4.95, c.hz) })).sort((a, b) => b.s - a.s)[0];
        };
        for (const [bell, hand] of [['do', 'hand-do'], ['re', 'hand-re'], ['mi', 'hand-mi'], ['fa', 'hand-fa'], ['sol', 'hand-sol'], ['la', 'hand-la'], ['ti', 'hand-ti'], ['do-high', 'hand-do-high']]) {
            const b = pitchOf(bell), h = pitchOf(hand);
            expect([h.degree, h.octave], hand).toEqual([b.degree, b.octave]);
        }
    });
});

describe('compileBoard for Pitch', () => {
    const made = board([page(T(0, 'do', 1), T(200, 're', 2), T(400, 'mi', 3))]);

    it('times each card from its own length: after a four-beat count-in, one second a beat at 60, ending where the next begins', () => {
        const times = made.project.timings ?? [];
        expect(made.timed).toBe(3);
        expect(times.map((t) => [t.st, t.et])).toEqual([[4, 5], [5, 7], [7, 10]]);
    });

    it('a note with no length chosen is held one beat', () => {
        const one = board([page(T(0, 'sol'))]);
        expect(one.project.timings?.[0]).toMatchObject({ st: 4, et: 5 });
    });

    it('sounds each card at its pitch in the Full track and not in the Backing track', () => {
        const full = samples(made.full), backing = samples(made.backing);
        const def = { tonic: 60 };
        const hz = (degree: number) => frequencyOf(def, { degree, octave: 0 })!;
        // do starts at 4 s, re at 5 s, mi at 7 s: each window holds its own pitch more strongly than the other two.
        const windows: [number, number, number][] = [[4.05, 4.9, 1], [5.05, 6.9, 2], [7.05, 9.9, 3]];
        for (const [from, to, degree] of windows) {
            const own = strength(full, from, to, hz(degree));
            for (const other of [1, 2, 3].filter((d) => d !== degree)) expect(own, `degree ${degree} against ${other}`).toBeGreaterThan(strength(full, from, to, hz(other)) * 3);
            expect(strength(backing, from, to, hz(degree)), `the Backing track at degree ${degree}`).toBeLessThan(own / 10);
        }
        expect(full.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(1);
    });

    it('the high do is an octave above the do, a different card', () => {
        const high = board([page(T(0, 'do-high', 2))]);
        const full = samples(high.full);
        const c4 = frequencyOf({ tonic: 60 }, { degree: 1, octave: 0 })!, c5 = frequencyOf({ tonic: 60 }, { degree: 1, octave: 1 })!;
        expect(strength(full, 4.05, 5.9, c5)).toBeGreaterThan(strength(full, 4.05, 5.9, c4) * 3);
    });

    it('a different tempo changes the times and not the lengths in beats', () => {
        const fast = board([page(T(0, 'do', 1), T(200, 're', 2), T(400, 'mi', 3))], { tempo: 120 });
        expect(fast.project.timings?.map((t) => [t.st, t.et])).toEqual([[2, 2.5], [2.5, 3.5], [3.5, 5]]);
    });

    it('a tile that is not a bell card is kept and left out of the timing; with no bell card at all it says so', () => {
        const own = { x: 600, y: 0, width: 150, height: 150, picture: `${PIC}own` };
        const mixed = board([page(T(0, 'do', 1), own as ReturnType<typeof T>)]);
        expect([mixed.timed, mixed.skipped]).toEqual([1, 1]);
        expect(() => board([page(own as ReturnType<typeof T>)])).toThrow(BoardError);
    });

    it('a length outside what a note can be held for is refused with a message, not made', () => {
        expect(() => board([page(T(0, 'do', 9))])).toThrow(BoardError);
        expect(() => board([page(T(0, 'do', 0))])).toThrow(BoardError);
    });

    it('a Rhythm card on a Pitch board is not a note, and a bell card on a Rhythm board is not a rhythm', () => {
        expect(() => board([page(T(0, 'beet', 1))])).toThrow(/at least one card/);
        expect(() => compileBoard({ title: 'x', pages: [page(T(0, 'do', 1))], tempo: 60, instrument: 'clap' })).toThrow(/at least one card/);
    });
});

describe('the audio choices of a Pitch board', () => {
    const one = (over: Partial<Parameters<typeof compileBoard>[0]>, beats = 4) => board([page(T(0, 'sol', beats))], over);
    const hz = frequencyOf({ tonic: 60 }, { degree: 5, octave: 0 })!;
    const energy = (w: Uint8Array, from: number, to: number) => { const x = samples(w); let e = 0; for (let i = Math.floor(from * SAMPLE_RATE); i < Math.floor(to * SAMPLE_RATE); i++) e += x[i] * x[i]; return e; };

    it('every sound plays the note at its pitch', () => {
        for (const sound of ['bell', 'xylophone', 'organ']) {
            const made = one({ sound }, 2);
            const full = samples(made.full);
            const own = strength(full, 4.05, 4.9, hz), other = strength(full, 4.05, 4.9, hz * 1.5);
            expect(own, sound).toBeGreaterThan(other * 3);
            expect(full.reduce((m, v) => Math.max(m, Math.abs(v)), 0), `${sound} does not clip`).toBeLessThan(1);
        }
    });
    it('the organ is held for as long as the card says, and the bell and the xylophone ring out', () => {
        // sol held 4 beats at 60 bpm: 4 s to 8 s, and the beat is left out so only the note is heard in its last second
        const tail = (sound: string) => energy(one({ sound, beat: false }).full, 7, 7.9);
        expect(tail('organ')).toBeGreaterThan(tail('bell') * 20);
        expect(tail('organ')).toBeGreaterThan(tail('xylophone') * 20);
    });
    it('with the beat off the Full track is the notes alone, the Backing track is still the beat, and the count-in length is the choice', () => {
        const noBeat = one({ beat: false }), withBeat = one({});
        expect(energy(noBeat.full, 0, 3.9)).toBe(0);               // no clicks in the count-in
        expect(energy(withBeat.full, 0, 3.9)).toBeGreaterThan(0);
        expect(energy(noBeat.backing, 0, 3.9)).toBeGreaterThan(0);
        const quick = one({ countIn: 0 });
        expect(quick.project.timings?.[0].st).toBe(0);
        expect(one({ countIn: 2 }).project.timings?.[0].st).toBe(2);
    });
    it('a board made again keeps the settings it is given', () => {
        const settings = { style: defaultStyle(), grid: defaultGrid(), scaffold: defaultScaffold(), latencyOffset: 0.25, view: 'result-view' } as Parameters<typeof compileBoard>[0]['settings'];
        const again = one({ settings });
        expect(JSON.stringify(again.project)).toContain('0.25');
        expect(JSON.stringify(one({}).project)).not.toContain('0.25');
    });
});

// The owner, 23 December 2026: the three lanes are the style a video starts in. They can show a board of bells the
// stave can write (src/teach/board-lanes.ts); any other board starts on the conveyor, as every board did.
describe('the style a board\'s video starts in', () => {
    const bells = [page(T(0, 'do', 1), T(160, 're', 2), T(320, 'do-high', 1))];
    it('a board of bells starts in the three lanes, in every key the stave writes', () => {
        for (const tonic of KEYS.filter((k) => staveKeyFor(k) !== undefined)) {
            const made = board(bells, { set: PITCH_RESOURCES.id, tonic });
            expect(made.project.styleConfig, keyName(tonic)).toEqual(lanesStart());
        }
        // The set left out is the bells, as it is recorded with the board's music.
        expect(board(bells).project.styleConfig.presentationMode).toBe('lanes');
        expect(board(bells).project.resources?.[0]).toMatchObject({ kind: 'pitch', set: 'pitch' });
    });
    it('a board of bells in a key the stave does not write starts on the conveyor', () => {
        const others = KEYS.filter((k) => staveKeyFor(k) === undefined);
        expect(others.length).toBeGreaterThan(0);
        for (const tonic of others) expect(board(bells, { set: PITCH_RESOURCES.id, tonic }).project.styleConfig, keyName(tonic)).toEqual(defaultStyle());
    });
    it('hand signs and written note cards start on the conveyor: the lanes are not for them', () => {
        const hands = [page(...HAND_RESOURCES.cards.slice(0, 3).map((c, i) => T(i * 160, c.id, 1)))];
        expect(board(hands, { set: HAND_RESOURCES.id }).project.styleConfig).toEqual(defaultStyle());
        const written = [page(...PITCH_CARD_RESOURCES.cards.slice(0, 3).map((c, i) => T(i * 160, c.id, 1)))];
        expect(board(written, { set: PITCH_CARD_RESOURCES.id }).project.styleConfig).toEqual(defaultStyle());
    });
    const carrying = (presentationMode: 'conveyor' | 'spotlight' | 'lanes' | 'lanesGrid') =>
        ({ style: { ...defaultStyle(), presentationMode, sheetMode: presentationMode.startsWith('lanes') }, grid: defaultGrid(), scaffold: defaultScaffold(), latencyOffset: 0, view: 'result-view' });
    const E_FLAT = 63, F = 65;
    it('made again, a board of bells keeps the style it was given and is not put back in the lanes', () => {
        for (const mode of ['spotlight', 'conveyor', 'lanesGrid'] as const)
            expect(board(bells, { set: PITCH_RESOURCES.id, settings: carrying(mode) }).project.styleConfig.presentationMode, mode).toBe(mode);
        // Nor where the video was owed the lanes: Spotlight was chosen since.
        expect(board(bells, { set: PITCH_RESOURCES.id, tonic: F, settings: carrying('spotlight'), lanesOwed: 'lanes' }).project.styleConfig.presentationMode).toBe('spotlight');
    });
    it('made again in a key the stave writes, a video on the conveyor that is owed the lanes goes into them; one that is owed nothing stays', () => {
        const back = board(bells, { set: PITCH_RESOURCES.id, tonic: F, settings: carrying('conveyor'), lanesOwed: 'lanes' });
        expect(back.project.styleConfig).toEqual({ ...carrying('conveyor').style, presentationMode: 'lanes', sheetMode: true });
        expect(board(bells, { set: PITCH_RESOURCES.id, tonic: F, settings: carrying('conveyor'), lanesOwed: false }).project.styleConfig.presentationMode).toBe('conveyor');
        // Owed Lanes grid, it goes back into Lanes grid.
        expect(board(bells, { set: PITCH_RESOURCES.id, tonic: F, settings: carrying('conveyor'), lanesOwed: 'lanesGrid' }).project.styleConfig).toEqual({ ...carrying('conveyor').style, presentationMode: 'lanesGrid', sheetMode: true });
        // With a round set up on the conveyor it stays there: the lanes draw no round.
        const round = { ...carrying('conveyor'), style: { ...carrying('conveyor').style, roundEnabled: true } };
        expect(board(bells, { set: PITCH_RESOURCES.id, tonic: F, settings: round, lanesOwed: 'lanes' }).project.styleConfig.presentationMode).toBe('conveyor');
        // Left out, nothing is owed: a caller that says nothing of the video before changes nothing.
        expect(board(bells, { set: PITCH_RESOURCES.id, tonic: F, settings: carrying('conveyor') }).project.styleConfig.presentationMode).toBe('conveyor');
        // Still in a key the stave does not write: nothing to go into.
        expect(board(bells, { set: PITCH_RESOURCES.id, tonic: E_FLAT, settings: carrying('conveyor'), lanesOwed: 'lanes' }).project.styleConfig.presentationMode).toBe('conveyor');
        // Hand signs are never the lanes', so their conveyor is theirs whatever is said to be owed.
        const hands = [page(...HAND_RESOURCES.cards.slice(0, 3).map((c, i) => T(i * 160, c.id, 1)))];
        expect(board(hands, { set: HAND_RESOURCES.id, tonic: F, settings: carrying('conveyor'), lanesOwed: 'lanes' }).project.styleConfig.presentationMode).toBe('conveyor');
    });
    it('says whether the lanes can show the board, and why not for a board of bells, as the page asks it', () => {
        expect(board(bells, { set: PITCH_RESOURCES.id, tonic: F }).lanes).toEqual({ ok: true, why: '' });
        const not = board(bells, { set: PITCH_RESOURCES.id, tonic: E_FLAT }).lanes;
        expect(not.ok).toBe(false);
        expect(not.why).toBe('The lanes show the board on the stave. Do is on E flat, a key of three flats. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.');
        // Carried into such a key, the lanes are kept in what is made: the page shows what it can and says so (index.tsx, shownMode).
        expect(board(bells, { set: PITCH_RESOURCES.id, tonic: E_FLAT, settings: carrying('lanes') }).project.styleConfig.presentationMode).toBe('lanes');
        const hands = [page(...HAND_RESOURCES.cards.slice(0, 3).map((c, i) => T(i * 160, c.id, 1)))];
        expect(board(hands, { set: HAND_RESOURCES.id }).lanes).toEqual({ ok: false, why: '' });
    });
});

describe('a board in a key (the owner, 18 December: do sounds where the key puts it, and the teacher chooses the key)', () => {
    /** The note that sounds strongest in the first card's time (after the four-beat count-in at 60), as a MIDI number. */
    const loudest = (made: ReturnType<typeof board>) => {
        const full = samples(made.full);
        return Array.from({ length: 30 }, (_, i) => 52 + i).map((midi) => ({ midi, s: strength(full, 4.05, 4.95, frequencyOfMidi(midi)) })).sort((a, b) => b.s - a.s)[0].midi;
    };

    it('a board of bells or hand signs is heard in the key chosen: do on its note, every card keeping its step from do', () => {
        for (const tonic of KEYS) {
            expect(loudest(board([page(T(0, 'do', 1))], { tonic })), `do in ${keyName(tonic)}`).toBe(tonic);
            expect(loudest(board([page(T(0, 'sol', 1))], { tonic })), `sol in ${keyName(tonic)}`).toBe(tonic + 7);
            expect(loudest(board([page(T(0, 'hand-do-high', 1))], { tonic })), `the high do in ${keyName(tonic)}`).toBe(tonic + 12);
        }
        expect(loudest(board([page(T(0, 'do', 1))])), 'C if no key is given').toBe(60);
        // The timing is the key's to keep: the same board in another key has the same steps and times.
        const inC = board([page(T(0, 'do', 1), T(200, 'mi', 2))]), inD = board([page(T(0, 'do', 1), T(200, 'mi', 2))], { tonic: 62 });
        expect(inD.project.timings).toEqual(inC.project.timings);
        expect(inD.full).not.toEqual(inC.full);
    });

    it('a board of stave or pitch cards is heard at the pitches written, whatever key is given', () => {
        for (const card of [...NOTATION_RESOURCES.cards, ...PITCH_CARD_RESOURCES.cards].map((c) => c.id))
            for (const tonic of [58, 62, 65]) expect(loudest(board([page(T(0, card, 1))], { tonic })), `${card} (key ${tonic} given)`).toBe(CARD_PITCHES[card]);
    });

    it('a key outside the pitch model\'s range is refused, as any bad tune is', () => {
        expect(() => board([page(T(0, 'do', 1))], { tonic: 20 })).toThrow(BoardError);
    });
});

describe('keys and scale points', () => {
    it('the keys offered are B flat below middle C to the F above, named as a teacher says them', () => {
        expect(KEYS).toEqual([58, 59, 60, 61, 62, 63, 64, 65]);
        expect(KEYS.map(keyName)).toEqual(['B flat', 'B', 'C', 'D flat', 'D', 'E flat', 'E', 'F']);
        for (const k of KEYS) expect(isKey(k), String(k)).toBe(true);
        for (const v of [57, 66, 60.5, '60', null, undefined, NaN]) expect(isKey(v), String(v)).toBe(false);
    });

    it('scalePointOf undoes midiOf in every key, and refuses a note outside the key or below do', () => {
        for (const tonic of KEYS)
            for (let degree = 1; degree <= 7; degree++)
                for (const octave of [0, 1, 2]) expect(scalePointOf(tonic, midiOf({ tonic }, { degree, octave })!), `${degree}:${octave} in ${tonic}`).toEqual({ degree, octave });
        expect(scalePointOf(60, 61), 'C sharp is not in C major').toBeNull();
        expect(scalePointOf(60, 59), 'below do').toBeNull();
        expect(scalePointOf(62, 66), 'F sharp is mi in D').toEqual({ degree: 3, octave: 0 });
    });
});
