import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    ACTIVITIES, KEY_RANGE, REST, ROUNDS, SCALES, TAP_ROUNDS, balanced, keysOf, levelNameOf, levelsOf, mostFor, outcomeOf, passMark, pictureId, pointsFor, roundsFor, roundsOf,
    scalesOf, scoreOf, summary,
    type Area, type Kind, type Level, type Look,
} from '../../src/exercises/model';
import { PENTATONIC, inPentatonic } from '../../src/music/pitch';
import { DEFAULT_SETTINGS, TEMPOS, beatSeconds, parseSettings, recordOf, settingsFrom } from '../../src/exercises/settings';
import { clamp, countInOf, echoTrack, melody, pitchRow, rhythm, takeTrack, SAMPLE_RATE, NOTE_SECONDS } from '../../src/exercises/sound';
import { beatSounds, delayFrom, judge, POINTS, soundsOf, WINDOW, type Tap } from '../../src/exercises/rhythm-time';
import { LEVELS } from '../../src/audio/levels';
import { bell, click, mixHits, organ, seededRandom, woodblock } from '../../src/audio/synth';
import { MIDI, STAFF_STEP, STAVE_NOTES, isStaveNote } from '../../src/notation/stave';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES, CARD_PITCHES } from '../../src/teach/resource-sets';

/** A note's place in steps of the scale: a scale point from do, a stave note by its line or space. Only differences count. */
const placeOf = (id: string) => (isStaveNote(id) ? STAFF_STEP[id] : CARD_NOTES[id].octave * 7 + CARD_NOTES[id].degree);
import { CARD_FILES } from '../../src/workspace/card-art';

/** The degree of the scale a note is (1 do to 7 ti): a card's own, or a stave note's in the key of C, as Notation hears it. */
const degreeOf = (id: string) => (isStaveNote(id) ? ((STAFF_STEP[id] - STAFF_STEP.c4) % 7 + 7) % 7 + 1 : CARD_NOTES[id].degree);

/**
 * Every activity, look and level, on each scale its area has, with a label for messages. A level the two scales share is
 * listed once, under the whole scale.
 */
const ALL: { area: Area; kind: Kind; look: Look; level: Level; index: number; label: string }[] = (Object.keys(ACTIVITIES) as Area[]).flatMap((area) =>
    ACTIVITIES[area].flatMap((a) => a.looks.flatMap((look) => scalesOf(area).flatMap((scale) =>
        levelsOf(area, a.kind, look, scale)
            .map((level, index) => ({ area, kind: a.kind, look, level, index, label: `${area} ${a.kind} ${look} ${levelNameOf(level)}` }))
            .filter(({ level }) => scale === 'whole' || level.scale === 'pentatonic')))));
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);

describe('the activities and their levels', () => {
    // An activity's start (src/exercises/page.ts) says what to do in these words, a sentence to a line.
    it('what an activity says to do is whole sentences, each ended by a full stop or a question mark; Tap the rhythm is two', () => {
        const all = (Object.keys(ACTIVITIES) as Area[]).flatMap((area) => ACTIVITIES[area]);
        expect(all).toHaveLength(10);
        for (const a of all) expect(a.about, a.title).toMatch(/^[A-Z][^.?!;]*[.?](?: [A-Z][^.?!;]*[.?])*$/);
        expect(ACTIVITIES.rhythm.find((a) => a.kind === 'tap')!.about).toBe('See the cards and hear the rhythm, then tap it. Hold the long notes.');
    });

    // Sentences are told apart without a pattern that looks behind, there and everywhere in the app. Safari before 16.4,
    // which older tablets cannot be taken past, reads such a pattern as an error in the page's whole script, and nothing
    // of the page would load.
    it('no pattern in the app looks behind', () => {
        const root = path.resolve(__dirname, '../..');
        // Every script a page loads: the app's own, whatever its file is called, and what is written in the pages themselves.
        const pages = fs.readdirSync(root, { withFileTypes: true }).flatMap((e) => (e.isFile() && e.name.endsWith('.html') ? [e.name]
            : e.isDirectory() && !/^(node_modules|dist|dist-test|docs|test|\.)/.test(e.name) && fs.existsSync(path.join(root, e.name, 'index.html')) ? [`${e.name}/index.html`] : []));
        expect(pages).toEqual(expect.arrayContaining(['index.html', 'resource-creator/index.html', 'resources/index.html', 'ensemble/index.html']));
        const files = ['index.tsx', ...pages, ...(fs.readdirSync(path.join(root, 'src'), { recursive: true }) as string[]).filter((f) => /\.[cm]?[jt]sx?$/.test(f)).map((f) => `src/${f}`)];
        expect(files).toEqual(expect.arrayContaining(['index.tsx', 'src/exercises/page.ts', 'src/ensemble/page.ts', 'src/workspace/stave-maker.ts', 'src/audio/wav.mjs']));
        expect(files.flatMap((f) => fs.readFileSync(path.join(root, f), 'utf8').split('\n').flatMap((line, i) => (/\(\?<[=!]/.test(line) ? [`${f}:${i + 1}`] : [])))).toEqual([]);
    });

    it('each area offers its activities, each with levels in every look it offers', () => {
        expect(ACTIVITIES.rhythm.map((a) => a.kind)).toEqual(['pulse', 'tap', 'echo', 'perception', 'dictation']);
        expect(ACTIVITIES.pitch.map((a) => a.kind)).toEqual(['perception', 'dictation']);
        expect(ACTIVITIES.notation.map((a) => a.kind)).toEqual(['reading', 'perception', 'dictation']);
        for (const area of Object.keys(ACTIVITIES) as Area[])
            for (const a of ACTIVITIES[area])
                for (const look of a.looks) expect(levelsOf(area, a.kind, look).length, `${area} ${a.kind} ${look}`).toBeGreaterThanOrEqual(3);
        expect(levelsOf('rhythm', 'reading', 'characters')).toEqual([]);
        expect(levelsOf('pitch', 'perception', 'stave')).toEqual([]);
    });

    it('every card in every level has a picture in its look and a sound; the long notes are syllables, the rest a character', () => {
        for (const { look, level, label, kind } of ALL)
            for (const id of level.cards) {
                // A pitch card is drawn as it is needed (src/notation/stave.ts), never a file: its note must be one it can draw.
                const drawn = look === 'pitches';
                if (drawn) expect(STAVE_NOTES as readonly string[], `${label}: ${id}`).toContain(id);
                else expect(CARD_FILES[pictureId(look, id)], `${label}: ${pictureId(look, id)}`).toBeTruthy();
                if (kind === 'reading') expect(CARD_FILES[pictureId('stave', id)], `${label}: the stave card of ${id}`).toBeTruthy();
                if (look === 'characters' || look === 'syllables') {
                    expect(CARD_BEATS[id], id).toBeTruthy();
                    if ((CARD_LENGTH[id] ?? 1) > 1) expect(look, `${label}: ${id}`).toBe('syllables');
                    if (id === REST) expect(look, `${label}: ${id}`).toBe('characters');
                } else if (look === 'stave' || look === 'pitches') {
                    // A Notation card is a note on the stave: filed by its pitch, heard at that pitch.
                    expect(isStaveNote(id), `${label}: ${id}`).toBe(true);
                    expect(CARD_PITCHES[pictureId(look, id)], `${label}: ${id}`).toBe(MIDI[id as keyof typeof MIDI]);
                } else expect(CARD_NOTES[pictureId(look, id)], `${label}: ${id}`).toBeTruthy();
            }
        // Keep the beat has no cards: each level is the beat, with less support.
        for (const level of levelsOf('rhythm', 'pulse', 'beat')) {
            expect(level.cards).toEqual([]);
            expect(level.beats).toBe(8);
        }
    });

    it('Keep the beat takes the supports away level by level: the click, then the light, then both after four beats', () => {
        expect(levelsOf('rhythm', 'pulse', 'beat').map((l) => l.support)).toEqual([
            { click: 'all', lamp: 'all' }, { click: 'none', lamp: 'all' }, { click: 'all', lamp: 'none' }, { click: 'start', lamp: 'start' },
        ]);
        expect(levelsOf('rhythm', 'pulse', 'characters')).toEqual([]);
    });

    it('a level asks for at least as much as the one before it, and more, on either scale', () => {
        for (const area of Object.keys(ACTIVITIES) as Area[])
            for (const a of ACTIVITIES[area])
                for (const look of a.looks) for (const scale of scalesOf(area)) {
                    const levels = levelsOf(area, a.kind, look, scale);
                    if (a.kind === 'pulse') continue;                 // its levels take supports away instead (tested above)
                    const size = (l: Level) => l.beats ?? l.length;
                    for (let i = 1; i < levels.length; i++) {
                        expect(levels[i].cards.length).toBeGreaterThanOrEqual(levels[i - 1].cards.length);
                        expect(size(levels[i])).toBeGreaterThanOrEqual(size(levels[i - 1]));
                        expect(levels[i].cards.length + size(levels[i]), `${area} ${a.kind} ${look} ${scale} ${levels[i].name}`).toBeGreaterThan(levels[i - 1].cards.length + size(levels[i - 1]));
                    }
                }
    });

    it('the pentatonic scale is do, re, mi, sol and la: the scale without fa and ti, its two notes a semitone from a neighbour', () => {
        expect(PENTATONIC).toEqual([1, 2, 3, 5, 6]);
        expect([1, 2, 3, 4, 5, 6, 7].filter(inPentatonic)).toEqual([1, 2, 3, 5, 6]);
        // Semitones above do of each degree of the major scale: no two the pentatonic scale keeps are one apart, and the two
        // it leaves out are each one from a note it keeps (fa from mi, ti from the do above).
        const above = [0, 2, 4, 5, 7, 9, 11];
        const kept = PENTATONIC.map((d) => above[d - 1]);
        for (const a of kept) for (const b of kept) expect(Math.abs(a - b) % 12 === 1 || Math.abs(a - b) % 12 === 11, `${a} and ${b}`).toBe(false);
        expect(above[4 - 1] - above[3 - 1]).toBe(1);
        expect(12 - above[7 - 1]).toBe(1);
    });

    it('Pitch and Notation have their levels on the pentatonic scale too, with no fa and no ti; Rhythm has no scale', () => {
        expect(SCALES).toEqual(['whole', 'pentatonic']);
        expect(scalesOf('rhythm')).toEqual(['whole']);
        expect(scalesOf('pitch')).toEqual(SCALES);
        expect(scalesOf('notation')).toEqual(SCALES);
        for (const a of ACTIVITIES.rhythm) for (const look of a.looks) expect(levelsOf('rhythm', a.kind, look, 'pentatonic'), `rhythm ${a.kind}`).toEqual([]);
        // A scale that is not asked for is the whole one, as every level was.
        expect(levelsOf('pitch', 'perception', 'bells')).toBe(levelsOf('pitch', 'perception', 'bells', 'whole'));

        for (const area of ['pitch', 'notation'] as const)
            for (const a of ACTIVITIES[area]) for (const look of a.looks) {
                const whole = levelsOf(area, a.kind, look), five = levelsOf(area, a.kind, look, 'pentatonic');
                const what = `${area} ${a.kind} ${look}`;
                expect(five.length, `${what}: as many levels on either scale`).toBe(whole.length);
                expect(five.map((l) => l.name), what).toEqual(whole.map((l) => l.name));
                five.forEach((level, i) => {
                    for (const id of level.cards) expect(inPentatonic(degreeOf(id)), `${what} ${level.name}: ${id}`).toBe(true);
                    // A level of the whole scale with no fa and no ti is the same level here; any other has one of its own.
                    const shared = whole[i].cards.every((id) => inPentatonic(degreeOf(id)));
                    if (shared) expect(level, `${what} ${level.name}: the same level`).toBe(whole[i]);
                    else expect(level.scale, `${what} ${level.name}: a level of its own`).toBe('pentatonic');
                    expect(whole[i].scale, `${what} ${whole[i].name}: a whole-scale level is not marked`).toBeUndefined();
                    expect({ length: level.length, leap: level.leap }, `${what} ${level.name}: as long, and as wide a step`).toEqual({ length: whole[i].length, leap: whole[i].leap });
                    expect(levelNameOf(level)).toBe(level.scale === 'pentatonic' ? `${level.name}, pentatonic` : level.name);
                });
                // Something is the pentatonic scale's own, and the first level is not: a class meets no new level 1.
                expect(five.some((l) => l.scale === 'pentatonic'), what).toBe(true);
                expect(five[0], what).toBe(whole[0]);
                // The last level is the whole pentatonic scale with the high do, each of its five degrees once and do twice.
                expect(five[five.length - 1].cards.map(degreeOf), what).toEqual([1, 2, 3, 5, 6, 1]);
            }
        expect(levelsOf('pitch', 'perception', 'bells', 'pentatonic').map((l) => [l.about, l.cards])).toEqual([
            ['Do, sol or the high do: higher, lower or the same', ['do', 'sol', 'do-high']],
            ['Do, mi, sol or the high do', ['do', 'mi', 'sol', 'do-high']],
            ['The pentatonic scale: do, re, mi, sol and la', ['do', 're', 'mi', 'sol', 'la']],
            ['The pentatonic scale with the high do', ['do', 're', 'mi', 'sol', 'la', 'do-high']],
        ]);
        expect(levelsOf('pitch', 'dictation', 'hands', 'pentatonic').map((l) => [l.about, l.cards, l.length, l.leap])).toEqual([
            ['Three notes from do, mi and sol', ['do', 'mi', 'sol'], 3, 4],
            ['Four notes from the pentatonic scale, by steps and skips', ['do', 're', 'mi', 'sol', 'la'], 4, 2],
            ['Five notes from the pentatonic scale and the high do', ['do', 're', 'mi', 'sol', 'la', 'do-high'], 5, 4],
        ]);
        expect(levelsOf('notation', 'reading', 'pitches', 'pentatonic').map((l) => [l.about, l.cards])).toEqual([
            ['C (below the stave), G (the second line) or high C (the third space)', ['c4', 'g4', 'c5']],
            ['Add E, on the bottom line', ['c4', 'e4', 'g4', 'c5']],
            ['The pentatonic scale on C: C, D, E, G and A', ['c4', 'd4', 'e4', 'g4', 'a4']],
            ['The pentatonic scale on C, with high C', ['c4', 'd4', 'e4', 'g4', 'a4', 'c5']],
        ]);
    });

    it('Pitch and Notation ask with the same steps between the notes, Notation filing and naming them by pitch; a picture is found by look', () => {
        for (const scale of SCALES) expect(levelsOf('pitch', 'perception', 'bells', scale), scale).toBe(levelsOf('pitch', 'perception', 'hands', scale));
        // The same sizes of step from the level's first note, the same lengths and leaps; Notation's notes are pitches.
        const shape = (levels: readonly Level[]) => levels.map((l) => ({ length: l.length, leap: l.leap, steps: l.cards.map((c) => placeOf(c) - placeOf(l.cards[0])) }));
        for (const scale of SCALES)
            for (const kind of ['perception', 'dictation'] as const) expect(shape(levelsOf('notation', kind, 'stave', scale)), `${kind} ${scale}`).toEqual(shape(levelsOf('pitch', kind, 'bells', scale)));
        for (const scale of SCALES)
            for (const kind of ['perception', 'dictation', 'reading'] as const)
                for (const level of levelsOf('notation', kind, kind === 'reading' ? 'pitches' : 'stave', scale)) for (const id of level.cards) expect(isStaveNote(id), `${kind} ${scale} ${level.name}: ${id}`).toBe(true);
        // Notation never names a note by its solfa: a note on the stave is a fixed pitch, and do moves with the key.
        expect(ACTIVITIES.notation.find((a) => a.kind === 'reading')).toMatchObject({ looks: ['pitches'], about: 'A note on the stave: which pitch is it?' });
        for (const a of ACTIVITIES.notation) {
            expect(a.about, a.kind).not.toMatch(/\b(do|re|mi|fa|sol|la|ti|bell|bells|letter|letters)\b/i);
            for (const look of a.looks) for (const scale of SCALES) for (const level of levelsOf('notation', a.kind, look, scale)) expect(level.about, `${a.kind} ${scale} ${level.name}`).not.toMatch(/\b(do|re|mi|fa|sol|la|ti|letter|letters)\b/i);
        }
        expect(levelsOf('notation', 'reading', 'pitches')[0].about).toBe('C (below the stave), G (the second line) or high C (the third space)');
        expect(levelsOf('notation', 'reading', 'bells')).toEqual([]);
        expect(pictureId('hands', 'do-high')).toBe('hand-do-high');
        expect(pictureId('stave', 'g4')).toBe('staff-g4');
        expect(pictureId('pitches', 'g4')).toBe('pitch-g4');
        expect(pictureId('bells', 'sol')).toBe('sol');
        expect(pictureId('syllables', 'ta-di')).toBe('ta-di');
    });
});

describe('rounds: every answer needs listening (or reading)', () => {
    it('perception: two cards from the level; whatever card is shown, any card could be next, the same one included', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'perception')) {
            expect(level.cards.length, `${label}: at least three cards, so the first never tells the answer`).toBeGreaterThanOrEqual(3);
            const answersAfter = new Map<string, Set<string>>();
            for (const seed of SEEDS)
                for (const r of roundsOf(level, kind, seed)) {
                    expect(r.sequence, label).toHaveLength(2);
                    for (const id of r.sequence) expect(level.cards).toContain(id);
                    expect(r.choices).toEqual(level.cards);
                    expect(r.sequence[0], `${label}: a pattern never starts on a rest`).not.toBe(REST);
                    if (!answersAfter.has(r.sequence[0])) answersAfter.set(r.sequence[0], new Set());
                    answersAfter.get(r.sequence[0])!.add(r.sequence[1]);
                }
            for (const [first, answers] of answersAfter) expect([...answers].sort(), `${label}: after ${first}`).toEqual([...level.cards].sort());
        }
    });

    it('perception: the same card again (unison) in one or two rounds of each eight, never two running', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'perception'))
            for (const seed of SEEDS) {
                const same = roundsOf(level, kind, seed).map((r) => r.sequence[0] === r.sequence[1]);
                const n = same.filter(Boolean).length;
                expect(n, `${label} seed ${seed}: ${same}`).toBeGreaterThanOrEqual(1);
                expect(n, `${label} seed ${seed}: ${same}`).toBeLessThanOrEqual(2);
                for (let i = 1; i < same.length; i++) expect(same[i] && same[i - 1], `${label} seed ${seed}: ${same}`).toBe(false);
            }
    });

    it('perception: over a level every card is the answer about as often as any other, never three times running', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'perception' || x.kind === 'reading')) {
            for (const seed of SEEDS) {
                const answers = roundsOf(level, kind, seed).map((r) => r.sequence[1]);
                const counts = level.cards.map((c) => answers.filter((a) => a === c).length);
                expect(Math.max(...counts) - Math.min(...counts), `${label} seed ${seed}: ${answers}`).toBeLessThanOrEqual(1);
                for (let i = 2; i < answers.length; i++) expect(answers[i] === answers[i - 1] && answers[i] === answers[i - 2], `${label} seed ${seed}: ${answers}`).toBe(false);
            }
        }
    });

    it('patterns (dictation, tap, echo): the level\'s length in notes or beats; at least two different cards; a rest at most every four beats, never first; singable steps', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'dictation' || x.kind === 'tap' || x.kind === 'echo'))
            for (const seed of SEEDS)
                for (const r of roundsOf(level, kind, seed)) {
                    if (level.beats === undefined) expect(r.sequence, label).toHaveLength(level.length);
                    else expect(soundsOf(r.sequence).beats, `${label}: ${r.sequence}`).toBe(level.beats);
                    expect(new Set(r.sequence).size, `${label}: ${r.sequence}`).toBeGreaterThanOrEqual(2);
                    expect(r.sequence.filter((c) => c === REST).length, label).toBeLessThanOrEqual(Math.max(1, Math.floor((level.beats ?? level.length) / 4)));
                    expect(r.sequence[0], label).not.toBe(REST);
                    if (level.leap !== undefined)
                        for (let i = 1; i < r.sequence.length; i++) {
                            expect(Math.abs(placeOf(r.sequence[i]) - placeOf(r.sequence[i - 1])), `${label}: ${r.sequence}`).toBeLessThanOrEqual(level.leap);
                        }
                }
    });

    it('dictation: the first card shown never settles the rest; every place can be more than one card; a card may repeat, less often than it moves', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'dictation' && x.level.beats === undefined)) {
            const after = new Map<string, Set<string>[]>();
            let repeats = 0, steps = 0;
            for (const seed of SEEDS)
                for (const r of roundsOf(level, kind, seed)) {
                    const places = after.get(r.sequence[0]) ?? Array.from({ length: level.length }, () => new Set<string>());
                    r.sequence.forEach((id, i) => places[i].add(id));
                    after.set(r.sequence[0], places);
                    for (let i = 1; i < r.sequence.length; i++) { steps++; if (r.sequence[i] === r.sequence[i - 1]) repeats++; }
                }
            for (const [first, places] of after) for (let i = 1; i < level.length; i++) expect(places[i].size, `${label}: after ${first}, place ${i + 1}`).toBeGreaterThanOrEqual(2);
            expect(repeats, `${label}: a card repeated straight after itself`).toBeGreaterThan(0);
            expect(repeats / steps, `${label}: repeats are the exception`).toBeLessThan(0.25);
        }
    });

    it('reading: one note a round, shown on the stave and answered with the same note', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'reading'))
            for (const r of roundsOf(level, kind, 3)) {
                expect(r.sequence, label).toHaveLength(2);
                expect(r.sequence[0]).toBe(r.sequence[1]);
            }
    });

    it('the same seed gives the same rounds, another seed others', () => {
        const level = levelsOf('rhythm', 'dictation', 'characters')[2];
        expect(roundsOf(level, 'dictation', 11)).toEqual(roundsOf(level, 'dictation', 11));
        expect(roundsOf(level, 'dictation', 11)).not.toEqual(roundsOf(level, 'dictation', 12));
    });

    it('balanced: nothing from nothing', () => {
        expect(balanced([], 8, seededRandom(1))).toEqual([]);
        expect(balanced(['a', 'b'], 0, seededRandom(1))).toEqual([]);
    });

    it('balanced: each item as often as any other, to within one, and no run of three, for any count', () => {
        for (const n of [2, 3, 5, 8])
            for (const count of [1, 2, 7, 8, 9, 20])
                for (const seed of SEEDS.slice(0, 20)) {
                    const items = Array.from({ length: n }, (_, i) => i);
                    const out = balanced(items, count, seededRandom(seed));
                    expect(out).toHaveLength(count);
                    const counts = items.map((x) => out.filter((y) => y === x).length);
                    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
                    for (let i = 2; i < out.length; i++) expect(out[i] === out[i - 1] && out[i] === out[i - 2], `${n} items, ${count}: ${out}`).toBe(false);
                }
    });
});

describe('score', () => {
    it('quicker scores more, from 100 down to 20, and a wrong card scores nothing', () => {
        expect(pointsFor(0, true)).toBe(100);
        expect(pointsFor(1000, true)).toBe(100);
        expect(pointsFor(3000, true)).toBe(80);
        expect(pointsFor(9000, true)).toBe(20);
        expect(pointsFor(60_000, true)).toBe(20);
        expect(pointsFor(-5, true)).toBe(100);
        expect(pointsFor(500, false)).toBe(0);
        for (let ms = 0; ms < 12_000; ms += 250) expect(pointsFor(ms, true)).toBeGreaterThanOrEqual(pointsFor(ms + 250, true));
    });

    it('each card found in its place scores by the time per card; the round is right only when all are; or a flat 100 a card when not by speed', () => {
        expect(scoreOf(['do', 'mi', 'sol'], ['do', 'mi', 'sol'], 2000)).toEqual({ points: 200, right: true, marks: [true, true, true] });
        expect(scoreOf(['do', 're', 'sol'], ['do', 'mi', 'sol'], 2000)).toEqual({ points: 100, right: false, marks: [true, false, true] });
        expect(scoreOf(['do', 'mi', 'sol'], ['do', 'mi', 'sol'], 30_000).points).toBe(40);
        expect(scoreOf(['do', 'mi', 'sol'], ['do', 'mi', 'sol'], 30_000, false).points).toBe(200);
        expect(scoreOf([], ['do', 'mi'], 0)).toEqual({ points: 0, right: false, marks: [false, false] });
        expect(scoreOf(['sol', 'sol'], ['sol', 'sol'], 500)).toEqual({ points: 100, right: true, marks: [true, true] });
        expect(mostFor({ sequence: ['a', 'b', 'c', 'd'], choices: [] })).toBe(300);
    });

    it('a round is right without help, right after hearing it again, or not yet; six of eight right passes', () => {
        expect(outcomeOf({ right: true, replays: 0, points: 90 })).toBe('independent');
        expect(outcomeOf({ right: true, replays: 2, points: 60 })).toBe('prompted');
        expect(outcomeOf({ right: false, replays: 0, points: 0 })).toBe('not-yet');
        expect(outcomeOf({ right: false, replays: 1, points: 50 })).toBe('not-yet');
        const results = [
            ...Array.from({ length: 4 }, () => ({ right: true, replays: 0, points: 100 })),
            ...Array.from({ length: 2 }, () => ({ right: true, replays: 1, points: 50 })),
            ...Array.from({ length: 2 }, () => ({ right: false, replays: 0, points: 0 })),
        ];
        expect(summary(results)).toEqual({ right: 6, of: ROUNDS, independent: 4, prompted: 2, notYet: 2, points: 500, passed: true });
        expect(summary(results.slice(1)).passed).toBe(false);
    });
});

describe('teaching settings', () => {
    it('start from the defaults, calm motion as the device asks', () => {
        expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
        expect(parseSettings(null, true).calm).toBe(true);
        expect(parseSettings('not json', true)).toEqual({ ...DEFAULT_SETTINGS, calm: true });
        expect(parseSettings('[1,2]')).toEqual(DEFAULT_SETTINGS);
    });

    it('keep each choice on its own, and ignore what is not a choice; Reduce animation is the device\'s, not the record\'s', () => {
        const s = settingsFrom({ light: false, words: false, bySpeed: false, tempo: 60, calm: true, colour: 'no', countIn: 1, extra: true }, false);
        expect(s).toEqual({ ...DEFAULT_SETTINGS, light: false, words: false, bySpeed: false, tempo: 60, calm: false });
        expect(settingsFrom({ tempo: 70 }).tempo).toBe(DEFAULT_SETTINGS.tempo);
        // Reduce animation is this device's setting, shared with See Song: a "calm" in the record is not read.
        expect(settingsFrom({ calm: false }, true).calm).toBe(true);
        expect(settingsFrom({ calm: true }, false).calm).toBe(false);
        // ...and not written: the record keeps every setting but that one.
        expect(recordOf(settingsFrom({ light: false }, true))).toEqual(Object.fromEntries(Object.entries({ ...DEFAULT_SETTINGS, light: false }).filter(([k]) => k !== 'calm')));
        expect(TEMPOS.map(beatSeconds)).toEqual([1, 0.75, 0.6]);
    });

    it('keep one key for Pitch when the key does not change: C at first, any key offered, nothing else', () => {
        expect(DEFAULT_SETTINGS.key).toBe(60);
        for (const key of [58, 62, 65]) expect(settingsFrom({ changeKey: false, key }).key, String(key)).toBe(key);
        for (const key of [57, 66, 61.5, '62', null]) expect(settingsFrom({ key }).key, String(key)).toBe(60);
        expect(settingsFrom({ key: 62 })).toEqual({ ...DEFAULT_SETTINGS, key: 62 });
    });

    it('never colour the stave notes: do is scale point 1, not C; an old record that chose the colour keeps its other choices', () => {
        expect(Object.keys(DEFAULT_SETTINGS).filter((k) => /colou?r/i.test(k))).toEqual([]);
        for (const old of [{ staveColour: true, light: false }, { colour: true, light: false }]) {
            const s = settingsFrom(old);
            expect(s).toEqual({ ...DEFAULT_SETTINGS, light: false });
            expect(s).not.toHaveProperty('staveColour');
            expect(s).not.toHaveProperty('colour');
        }
    });
});

describe('sounds', () => {
    const energy = (samples: Float64Array, from: number, to: number) => {
        let e = 0;
        for (let i = Math.round(from * SAMPLE_RATE); i < Math.round(to * SAMPLE_RATE); i++) e += samples[i] ** 2;
        return e;
    };

    it('a tune has a bell for each note, a gap apart, and ends a gap after its last note', () => {
        const { samples, starts, countIn, end } = melody(['do', 'sol', 'mi']);
        expect(starts).toEqual([0, NOTE_SECONDS, 2 * NOTE_SECONDS]);
        expect(countIn).toEqual([]);
        expect(end).toBe(3 * NOTE_SECONDS);
        expect(samples.length).toBe(Math.round((2 * NOTE_SECONDS + 1.5) * SAMPLE_RATE));
        for (const t of starts) expect(energy(samples, t, t + 0.05)).toBeGreaterThan(0);
        expect(melody(['do', 'mi'], 1).starts).toEqual([0, 1]);
    });

    it('a row of pitches sounds each at its own pitch, a gap apart and for the same length, in the sound it is given: none of a tune\'s rhythm, and no unpitched sound', () => {
        // The release fixture's pitches, as Practise the pitch plays them: G, A, F sharp, G above middle C.
        const midis = [67, 69, 66, 67];
        const { samples, starts, countIn, shown, end } = pitchRow(midis, 0.75);
        expect(starts).toEqual([0, 0.75, 1.5, 2.25]);
        expect(countIn).toEqual([]);
        expect(shown).toEqual([]);
        expect(end).toBe(3);
        expect(samples.length).toBe(Math.round((2.25 + 1.5) * SAMPLE_RATE));
        // A bell for each, at the level of a bell heard by itself, and nothing else: no click, no knock, no clap.
        const bells = mixHits(midis.map((m, i) => ({ at: i * 0.75, voice: bell(equalTempered(m)), gain: LEVELS.bellAlone })), 3.75);
        let worst = 0;
        for (let i = 0; i < bells.length; i++) worst = Math.max(worst, Math.abs(samples[i] - bells[i]));
        expect(worst).toBeLessThan(1e-9);
        // Heard one at a time, each is the pitch its note is, to well within a quarter of a semitone.
        for (const m of [60, 62, 66, 67, 69, 70, 72, 73]) {
            const hz = pitchOf(pitchRow([m]).samples);
            expect(Math.abs(hz / equalTempered(m) - 1), `MIDI ${m}: ${hz.toFixed(1)} Hz`).toBeLessThan(0.005);
        }
        // The gap is the caller's (a beat of the tune's tempo); with none given, a note of Pitch's own rows.
        expect(pitchRow(midis, 0.5).starts).toEqual([0, 0.5, 1, 1.5]);
        expect(pitchRow([60, 64]).starts).toEqual([0, NOTE_SECONDS]);
        // A sound that is held stops before the next note, so each is heard to start: silence just before the second.
        const held = pitchRow([60, 60], 1, (hz, seconds) => organ(hz, seconds));
        expect(energy(held.samples, 0.1, 0.8)).toBeGreaterThan(1);
        expect(energy(held.samples, 0.95, 0.999)).toBe(0);
        expect(energy(held.samples, 1.05, 1.8)).toBeGreaterThan(1);
        // The same note twice is struck twice.
        const twice = pitchRow([67, 67], 0.75);
        expect(energy(twice.samples, 0.75, 0.8)).toBeGreaterThan(energy(twice.samples, 0.7, 0.75) * 2);
        // Nothing to sound: no step, and silence.
        expect(pitchRow([]).starts).toEqual([]);
        expect(energy(pitchRow([]).samples, 0, 1.4)).toBe(0);
    });

    it('a hand sign sounds as its bell, in any key; a note on the stave sounds at its own pitch, whatever the key', () => {
        expect(Array.from(melody(['hand-do', 'hand-sol']).samples)).toEqual(Array.from(melody(['do', 'sol']).samples));
        expect(Array.from(melody(['hand-do', 'hand-sol'], NOTE_SECONDS, 62).samples)).toEqual(Array.from(melody(['do', 'sol'], NOTE_SECONDS, 62).samples));
        for (const note of STAVE_NOTES)
            for (const tonic of [58, 60, 62, 65]) {
                const hz = pitchOf(melody([note], NOTE_SECONDS, tonic).samples);
                expect(Math.abs(hz / equalTempered(MIDI[note]) - 1), `${note} in the key of ${tonic}: ${hz.toFixed(1)} Hz`).toBeLessThan(0.005);
            }
    });

    it('a rhythm counts in, then claps where the syllables fall; a silent beat has only the click', () => {
        const beat = 0.6;
        const { samples, starts, countIn, end } = rhythm(['ta-di', REST], 2, beat);
        expect(countIn).toEqual([0, beat]);
        expect(starts).toEqual([2 * beat, 3 * beat]);
        expect(end).toBeCloseTo(4 * beat);
        expect(samples.length).toBe(Math.round((4 * beat + 0.6) * SAMPLE_RATE));
        const offTaDi = energy(samples, starts[0] + beat / 2, starts[0] + beat / 2 + 0.03);
        const offShh = energy(samples, starts[1] + beat / 2, starts[1] + beat / 2 + 0.03);
        expect(offTaDi).toBeGreaterThan(0);
        expect(offShh).toBeLessThan(offTaDi / 100);
    });

    it('clamp keeps samples in range', () => {
        expect(Array.from(clamp(new Float64Array([2, -3, 0.5])))).toEqual([1, -1, 0.5]);
    });
});

describe('addresses', async () => {
    const { routeOf, hashOf } = await import('../../src/exercises/route');
    it('name an area, an activity in a look, or a level, and drop what they cannot use', () => {
        expect(routeOf('#pitch')).toEqual({ area: 'pitch' });
        expect(routeOf('#Notation/Reading')).toEqual({ area: 'notation', kind: 'reading' });
        expect(routeOf('#pitch/perception/hands')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands' });
        expect(routeOf('#pitch/perception/hands/4')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands', level: 4 });
        expect(routeOf('#pitch/perception/hands/5')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands' });
        expect(routeOf('#pitch/perception/hands/0')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands' });
        expect(routeOf('#pitch/perception/hands/2x')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands' });
        expect(routeOf('#pitch/perception/stave/1')).toEqual({ area: 'pitch', kind: 'perception' });
        expect(routeOf('#pitch/reading/bells/1')).toEqual({ area: 'pitch' });
        // Read the note was once answered with the bells: a kept link to it opens its levels, now answered by pitch.
        expect(routeOf('#notation/reading/bells/2')).toEqual({ area: 'notation', kind: 'reading' });
        expect(routeOf('#notation/reading/pitches/2')).toEqual({ area: 'notation', kind: 'reading', look: 'pitches', level: 2 });
        expect(routeOf('#rhythm/dictation/syllables/3')).toEqual({ area: 'rhythm', kind: 'dictation', look: 'syllables', level: 3 });
        expect(routeOf('#rhythm/pulse/beat/4')).toEqual({ area: 'rhythm', kind: 'pulse', look: 'beat', level: 4 });
        expect(routeOf('#rhythm/tap/syllables/4')).toEqual({ area: 'rhythm', kind: 'tap', look: 'syllables', level: 4 });
        expect(routeOf('#pitch/tap/bells/1')).toEqual({ area: 'pitch' });
        expect(routeOf('')).toEqual({ area: 'rhythm' });
        expect(routeOf('#bogus/perception')).toEqual({ area: 'rhythm', kind: 'perception' });
        expect(routeOf('#%E0%A4%A')).toEqual({ area: 'rhythm' });
    });

    it('name the pentatonic levels after the look, where the area has that scale; an address that does not say is the whole scale\'s', () => {
        expect(routeOf('#pitch/perception/bells/pentatonic')).toEqual({ area: 'pitch', kind: 'perception', look: 'bells', scale: 'pentatonic' });
        expect(routeOf('#pitch/perception/bells/pentatonic/3')).toEqual({ area: 'pitch', kind: 'perception', look: 'bells', scale: 'pentatonic', level: 3 });
        expect(routeOf('#Notation/Reading/Pitches/Pentatonic/4')).toEqual({ area: 'notation', kind: 'reading', look: 'pitches', scale: 'pentatonic', level: 4 });
        // A level out of range, or not a number, gives the pentatonic levels; so does one past the scale's own last level.
        expect(routeOf('#pitch/dictation/hands/pentatonic/4')).toEqual({ area: 'pitch', kind: 'dictation', look: 'hands', scale: 'pentatonic' });
        expect(routeOf('#pitch/dictation/hands/pentatonic/0')).toEqual({ area: 'pitch', kind: 'dictation', look: 'hands', scale: 'pentatonic' });
        expect(routeOf('#pitch/dictation/hands/pentatonic/x')).toEqual({ area: 'pitch', kind: 'dictation', look: 'hands', scale: 'pentatonic' });
        // The scale is read after the look and nowhere else: after a level it is not an address this page writes.
        expect(routeOf('#pitch/perception/bells/3/pentatonic')).toEqual({ area: 'pitch', kind: 'perception', look: 'bells', level: 3 });
        expect(routeOf('#pitch/perception/pentatonic/3')).toEqual({ area: 'pitch', kind: 'perception' });
        // Rhythm has no scale: the word is a level it cannot use, so the activity's levels are shown.
        expect(routeOf('#rhythm/tap/syllables/pentatonic/2')).toEqual({ area: 'rhythm', kind: 'tap', look: 'syllables' });
        // An address with no scale is the whole scale's, exactly as before there was a choice.
        expect(routeOf('#pitch/perception/bells/3')).toEqual({ area: 'pitch', kind: 'perception', look: 'bells', level: 3 });
        expect('scale' in routeOf('#pitch/perception/bells/3')).toBe(false);
        expect(hashOf({ area: 'pitch', kind: 'perception', look: 'bells', scale: 'pentatonic', level: 4 })).toBe('#pitch/perception/bells/pentatonic/4');
        expect(hashOf({ area: 'pitch', kind: 'perception', look: 'bells', scale: 'pentatonic' })).toBe('#pitch/perception/bells/pentatonic');
        // A scale with no look to follow is not written: the page chooses the look, then the scale, when it draws.
        expect(hashOf({ area: 'pitch', kind: 'perception', scale: 'pentatonic' })).toBe('#pitch/perception');
        expect(hashOf({ area: 'pitch', scale: 'pentatonic' })).toBe('#pitch');
    });

    it('write back to the same address', () => {
        for (const hash of ['#pitch', '#notation/reading', '#pitch/perception/hands', '#notation/dictation/stave/3', '#rhythm/perception/characters/1',
            '#pitch/perception/hands/pentatonic', '#pitch/dictation/bells/pentatonic/3', '#notation/reading/pitches/pentatonic/4', '#notation/perception/stave/pentatonic'])
            expect(hashOf(routeOf(hash))).toBe(hash);
    });
});

describe('rhythm: sounds, taps and takes', () => {
    it('a pattern\'s sounds fall where its cards say, a long note lasting its two or four beats', () => {
        const { sounds, cardStarts, beats } = soundsOf(['ta-di', 'ta-a', 'ta-mi', 'ta-a-a-a']);
        expect(beats).toBe(8);
        expect(cardStarts).toEqual([0, 1, 3, 4]);
        expect(sounds.map((s) => [s.at, s.length, s.card, s.held])).toEqual([
            [0, 0.5, 0, false], [0.5, 0.5, 0, false], [1, 2, 1, true], [3, 0.75, 2, false], [3.75, 0.25, 2, false], [4, 4, 3, true],
        ]);
        expect(soundsOf([REST, 'beet']).sounds).toEqual([{ at: 1, length: 1, card: 1, held: false }]);
        expect(beatSounds(3).map((s) => s.at)).toEqual([0, 1, 2]);
    });

    it('taps on time, early, late, short, missed and extra; no tap counts for two sounds; count-in taps are not counted', () => {
        const sounds = soundsOf(['ta', 'ta-di', 'ta-a']).sounds;          // at 0, 1, 1.5 and 2 (held two beats)
        const W = WINDOW;
        const taps: Tap[] = [
            { at: -3 }, { at: -2 },                                       // along with the count-in: not counted
            { at: 0.05 },                                                 // ta: on time
            { at: 1.2 },                                                  // ta: late (within reach, past on time)
            { at: 1.5 },                                                  // di: on time
            { at: 2.02, up: 2.4 },                                        // ta-a: on time, but let go after 0.38 of 2 beats: short
            { at: 3.1 },                                                  // nothing there: extra
        ];
        const j = judge(sounds, taps, W);
        expect(j.marks).toEqual(['on-time', 'late', 'on-time', 'short']);
        expect(j.errors[0]).toBeCloseTo(0.05);
        expect(j.extra).toBe(1);
        expect(j.points).toBe(100 + 50 + 100 + 50 - 25);
        expect(j.right, 'a long note not held is not right yet').toBe(false);
        expect(judge(sounds, [{ at: 0.05 }, { at: 1.2 }, { at: 1.5 }, { at: 2.02, up: 3.8 }, { at: 3.1 }], W).right, 'held, one extra tap: right').toBe(true);
        // Held long enough: on time. A tap between two close sounds belongs to the nearer, never to both: 1.26 is nearer
        // di (1.5) than ta (1), and early for it.
        expect(judge(sounds, [{ at: 0 }, { at: 1 }, { at: 1.26 }, { at: 2, up: 3.5 }], W).marks).toEqual(['on-time', 'on-time', 'early', 'on-time']);
        expect(judge(sounds, [{ at: 0 }, { at: 1.25 }, { at: 2, up: 3.9 }], W).marks).toEqual(['on-time', 'late', 'missed', 'on-time']);
        // A missed sound is not right; nor is more than one extra tap.
        expect(judge(sounds, [{ at: 0 }, { at: 1 }, { at: 2, up: 4 }], W).right).toBe(false);
        expect(judge(beatSounds(4), [{ at: 0 }, { at: 0.5 }, { at: 1 }, { at: 1.5 }, { at: 2 }, { at: 3 }], W)).toMatchObject({ extra: 2, right: false });
        expect(judge([], [{ at: 1 }], W)).toMatchObject({ marks: [], points: 0, right: true });
    });

    it('the owner\'s rule: within a tenth of a beat (90% accurate) is on the beat, full points; further off is early or late, half', () => {
        const beat = beatSounds(2);
        expect(WINDOW).toEqual({ onTime: 0.1, near: 0.5 });
        expect(POINTS).toMatchObject({ 'on-time': 100, early: 50, late: 50, short: 50, missed: 0 });
        expect(judge(beat, [{ at: 0.1 }, { at: 0.9 }], WINDOW)).toMatchObject({ marks: ['on-time', 'on-time'], points: 200 });
        expect(judge(beat, [{ at: 0.12 }, { at: 0.85 }], WINDOW)).toMatchObject({ marks: ['late', 'early'], points: 100, right: true });
        // Far off, but nearer this beat than the next: still this beat's tap, late.
        expect(judge(beat, [{ at: 0.45 }, { at: 1.45 }], WINDOW).marks).toEqual(['late', 'late']);
        // No tap near a beat at all: missed; and points never fall below nothing.
        expect(judge(beatSounds(1), [{ at: 0.6 }, { at: 0.7 }, { at: 0.8 }, { at: 0.9 }], WINDOW)).toMatchObject({ marks: ['missed'], extra: 4, points: 0 });
    });

    it('the device\'s delay is the middle difference between clicks and taps, leaving out the first two and the stray', () => {
        const clicks = [0, 750, 1500, 2250, 3000, 3750, 4500, 5250];
        const taps = [400, 760, 1560, 2310, 3045, 3820, 4560, 5900];      // 5250 has no tap near it
        expect(delayFrom(clicks, taps)).toBe(60);
        expect(delayFrom(clicks, [1550, 2300])).toBeNull();
        expect(delayFrom(clicks, clicks.map((c) => c - 20))).toBe(-20);
    });

    it('tapping activities have four rounds a level, the others eight; three in four (six in eight) passes', () => {
        expect(roundsFor('pulse')).toBe(TAP_ROUNDS);
        expect(roundsFor('tap')).toBe(4);
        expect(roundsFor('perception')).toBe(ROUNDS);
        expect([passMark(4), passMark(8)]).toEqual([3, 6]);
        expect(roundsOf(levelsOf('rhythm', 'pulse', 'beat')[0], 'pulse', 1)).toEqual(Array.from({ length: 4 }, () => ({ sequence: [], choices: [] })));
        expect(roundsOf(levelsOf('rhythm', 'tap', 'syllables')[3], 'tap', 1)).toHaveLength(4);
        expect(summary([{ right: true, replays: 0, points: 1 }, { right: true, replays: 1, points: 1 }, { right: true, replays: 0, points: 1 }, { right: false, replays: 0, points: 0 }], 4).passed).toBe(true);
    });

    it('a take is a count-in and the beats to tap, clicked where the level keeps the click; an echo is the call, then as long again to answer', () => {
        const beat = 0.5;
        const take = takeTrack(8, 4, beat, (b) => b < 4);
        expect(take.tapFrom).toBe(2);
        expect(take.beatTimes).toEqual([2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5]);
        expect(take.end).toBe(6);
        const level = (t: number) => { let e = 0; for (let i = Math.round(t * SAMPLE_RATE); i < Math.round((t + 0.02) * SAMPLE_RATE); i++) e += take.samples[i] ** 2; return e; };
        expect(level(3.5)).toBeGreaterThan(0);                            // the fourth beat to tap: clicked
        expect(level(4)).toBe(0);                                         // the fifth: the click has gone
        const echo = echoTrack(['ta', 'ta-a', 'ta'], 4, beat);
        expect(echo.tapFrom).toBe((4 + 4) * beat);
        expect(echo.end).toBe((4 + 8) * beat);
        expect(echo.beatTimes).toHaveLength(4);
    });

    // The owner, 18 December 2026: where the count-in is longer than the pattern played after it, a woodblock knocks every
    // beat and the last beats count the pattern's own beats, 1 yellow and 2 orange; elsewhere the clicks stay.
    it('a count-in longer than the pattern knocks every beat and counts the pattern\'s own beats on its last ones', () => {
        expect(countInOf(2, 4)).toEqual([
            { knock: true, shown: null }, { knock: true, shown: null }, { knock: true, shown: 1 }, { knock: true, shown: 2 },
        ]);
        expect(countInOf(3, 4).map((c) => c.shown)).toEqual([null, 1, 2, 3]);
        for (const beats of [4, 8]) expect(countInOf(beats, 4)).toEqual(Array.from({ length: 4 }, () => ({ knock: false, shown: null })));
        expect(countInOf(2, 0)).toEqual([]);
    });

    it('Echo it back\'s two-beat pattern is counted in by the woodblock; a four-beat one by the click, as before', () => {
        const beat = 0.5;
        const firstBeat = (samples: Float64Array) => Array.from(samples.subarray(0, Math.round(beat * SAMPLE_RATE)));
        // At the app's one table of levels (src/audio/levels.ts): a knock, and the accented click that starts a bar.
        const knock = firstBeat(mixHits([{ at: 0, voice: woodblock(), gain: LEVELS.knock }], beat));
        const tick = firstBeat(mixHits([{ at: 0, voice: click(true), gain: LEVELS.accent }], beat));
        const two = echoTrack(['beet', 'cherry'], 4, beat);
        expect(two.shown).toEqual([null, null, 1, 2]);
        expect(firstBeat(two.samples)).toEqual(knock);
        const four = echoTrack(['beet', 'cherry', 'beet', 'cherry'], 4, beat);
        expect(four.shown).toEqual([null, null, null, null]);
        expect(firstBeat(four.samples)).toEqual(tick);
        // A listening round's two cards are counted in the same way; a take to keep the beat, the melodies, never.
        expect(rhythm(['beet', 'cherry'], 4, beat).shown).toEqual([null, null, 1, 2]);
        expect(firstBeat(rhythm(['beet', 'cherry'], 4, beat).samples)).toEqual(knock);
        expect(rhythm(['beet', 'cherry'], 0, beat).shown).toEqual([]);
        expect(takeTrack(8, 4, beat).shown).toEqual([null, null, null, null]);
        expect(melody(['do', 're']).shown).toEqual([]);
    });

    it('a hummed long note sounds all through its beats, where a clapped one is silent after its start', () => {
        const beat = 0.5;
        const at = (samples: Float64Array, t: number) => { let e = 0; for (let i = Math.round(t * SAMPLE_RATE); i < Math.round((t + 0.03) * SAMPLE_RATE); i++) e += samples[i] ** 2; return e; };
        const hum = rhythm(['ta-a'], 0, beat, 'hum').samples;
        const clapped = rhythm(['ta-a'], 0, beat, 'clap').samples;
        // Halfway through its second beat, off the click: the hum still sounds; the clap has long died away.
        expect(at(hum, 0.75)).toBeGreaterThan(100 * at(clapped, 0.75));
    });
});

describe('tap settings', () => {
    it('keep the device delay, within its bounds; the old tap window choice (generous or standard) is not read', () => {
        expect(DEFAULT_SETTINGS.tapDelay).toBe(0);
        expect(DEFAULT_SETTINGS).not.toHaveProperty('tapWindow');
        expect(settingsFrom({ tapWindow: 'standard', tapDelay: 55.4 })).not.toHaveProperty('tapWindow');
        expect(settingsFrom({ tapDelay: 55.4 }).tapDelay).toBe(55);
        expect(settingsFrom({ tapDelay: 9999 }).tapDelay).toBe(400);
        expect(settingsFrom({ tapDelay: -999 }).tapDelay).toBe(-150);
        expect(settingsFrom({ tapDelay: 'soon' }).tapDelay).toBe(0);
    });
});

describe('a take in words', async () => {
    const { takeSummary } = await import('../../src/exercises/rhythm-time');
    it('says how many were on time, which way the rest leaned, and what was missed, short or extra', () => {
        expect(takeSummary({ marks: ['on-time', 'on-time', 'late'], errors: [], extra: 0, points: 260, right: true })).toBe('Yes! 2 of 3 on time · a little late · +260');
        expect(takeSummary({ marks: ['early', 'missed', 'short'], errors: [], extra: 2, points: 70, right: false })).toBe('0 of 3 on time · a little early · hold the long note longer · 1 missed · 2 extra taps · +70');
        expect(takeSummary({ marks: ['early', 'late'], errors: [], extra: 1, points: 95, right: true })).toBe('Yes! 0 of 2 on time · some early, some late · 1 extra tap · +95');
    });
});

/** The strength of one frequency in a stretch of samples, `from` to `to` seconds (the Goertzel algorithm). */
function strength(x: Float64Array, from: number, to: number, hz: number): number {
    const w = (2 * Math.PI * hz) / SAMPLE_RATE, coeff = 2 * Math.cos(w);
    let s1 = 0, s2 = 0;
    for (let i = Math.floor(from * SAMPLE_RATE); i < Math.floor(to * SAMPLE_RATE); i++) { const v = x[i] + coeff * s1 - s2; s2 = s1; s1 = v; }
    return Math.sqrt(s1 * s1 + s2 * s2 - coeff * s1 * s2);
}
/** The loudest pitch of a bell note, from 150 to 800 hertz: a coarse sweep, then a fine one round the best. */
function pitchOf(x: Float64Array): number {
    const best = (lo: number, hi: number, step: number) => {
        let at = lo, most = -1;
        for (let f = lo; f <= hi; f += step) { const v = strength(x, 0.05, 0.45, f); if (v > most) { most = v; at = f; } }
        return at;
    };
    const rough = best(150, 800, 2);
    return best(rough - 3, rough + 3, 0.05);
}
const equalTempered = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

describe('Pitch in any key (movable do: the steps between notes are what is heard)', () => {
    it('a fifth is a fifth whatever the key: do is the key\'s note and sol is half as high again, on every key', () => {
        for (let tonic = KEY_RANGE.low; tonic <= KEY_RANGE.high; tonic++) {
            const doHz = pitchOf(melody(['do'], NOTE_SECONDS, tonic).samples);
            const solHz = pitchOf(melody(['sol'], NOTE_SECONDS, tonic).samples);
            expect(Math.abs(doHz / equalTempered(tonic) - 1), `do in key ${tonic}`).toBeLessThan(0.005);
            expect(Math.abs(solHz / doHz / 1.5 - 1), `the fifth in key ${tonic}`).toBeLessThan(0.005);
        }
        // With no key given, C, as before.
        expect(Math.abs(pitchOf(melody(['do']).samples) / equalTempered(60) - 1)).toBeLessThan(0.005);
    });

    it('a key for each round, from the B flat below middle C to the F above it, from the seed, never the same twice running', () => {
        expect(KEY_RANGE).toEqual({ low: 58, high: 65 });
        for (const seed of SEEDS) {
            const keys = keysOf(8, seed);
            expect(keys).toHaveLength(8);
            expect(keysOf(8, seed), 'the same seed, the same keys').toEqual(keys);
            keys.forEach((k, i) => {
                expect(k).toBeGreaterThanOrEqual(KEY_RANGE.low);
                expect(k).toBeLessThanOrEqual(KEY_RANGE.high);
                if (i > 0) expect(k, `seed ${seed}, round ${i + 1}`).not.toBe(keys[i - 1]);
            });
        }
        expect(new Set(SEEDS.flatMap((s) => keysOf(8, s))).size, 'every key in the range is used').toBe(8);
        expect(keysOf(8, 1)).not.toEqual(keysOf(8, 2));
    });

    it('a new key each round unless the teacher keeps Pitch in C; an older record without the choice gets new keys', () => {
        expect(DEFAULT_SETTINGS.changeKey).toBe(true);
        expect(settingsFrom({ light: false }).changeKey).toBe(true);
        expect(settingsFrom({ changeKey: false }).changeKey).toBe(false);
        expect(settingsFrom({ changeKey: 'no' }).changeKey).toBe(true);
    });
});
