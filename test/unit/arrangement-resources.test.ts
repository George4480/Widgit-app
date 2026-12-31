// The files a piece can be made into (src/teach/arrangement-resources.ts): which there are, for all the parts and for each
// group; what each is called on the page and as a download; and which cannot be made, and why, held against what the
// mixer and the lanes really do with the same piece.
import { describe, expect, it } from 'vitest';
import type { Arrangement, Part } from '../../src/music/arrangement';
import { lanesOfPiece, mixerOf, partProblems } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { resourcesOf, type Offer } from '../../src/teach/arrangement-resources';

const PIECE = demoArrangement();
const [DRUM, TUNE, BELLS, FRUIT] = PIECE.parts.map((p) => p.id);
/** The piece with something of its parts changed, by their ids. */
const changed = (changes: Readonly<Record<string, (p: Part) => Partial<Part>>>, arr = PIECE): Arrangement => ({ ...arr, parts: arr.parts.map((p) => (changes[p.id] ? { ...p, ...changes[p.id](p) } : p)) });
const sounding = (sound: Partial<Part['sound']>) => (p: Part) => ({ sound: { ...p.sound, ...sound } });
const SILENT = sounding({ muted: true });
/** Its parts called something else. */
const called = (...names: string[]): Arrangement => ({ ...PIECE, parts: names.map((name, i) => ({ ...PIECE.parts[i], name })) });

const offers = (arr: Arrangement): readonly Offer[] => resourcesOf(arr).flatMap((row) => row.offers);
const files = (arr: Arrangement) => offers(arr).map((o) => o.file);
/** Why each file cannot be made, by what it is called; the ones that can be are left out. */
const off = (arr: Arrangement) => Object.fromEntries(offers(arr).flatMap((o) => (o.why === null ? [] : [[o.file.replace(/^Example piece( - )?/, '') || 'all', o.why]])));

describe('what is offered', () => {
    it('one file of all the parts, then for each part in the lanes\' order itself alone and the piece without it', () => {
        expect(resourcesOf(PIECE).map((row) => [row.part, ...row.offers.map((o) => `${o.word} ${JSON.stringify(o.make)}`)])).toEqual([
            [null, 'Video {"kind":"video","hear":null}'],
            ...PIECE.parts.map(({ id }) => [id, `Alone {"kind":"video","hear":{"only":"${id}"}}`, `Without {"kind":"video","hear":{"without":"${id}"}}`]),
        ]);
        expect(off(PIECE)).toEqual({});
        // Moved to another lane, a part's row goes with it.
        const turned = { ...PIECE, parts: [...PIECE.parts].reverse() };
        expect(resourcesOf(turned).map((row) => row.part)).toEqual([null, FRUIT, BELLS, TUNE, DRUM]);
    });

    it('and of a piece of one part, itself alone', () => {
        const one = { ...PIECE, parts: PIECE.parts.slice(0, 1) };
        expect(resourcesOf(one)).toEqual([{ part: null, offers: [{ make: { kind: 'video', hear: null }, word: 'Video', name: 'Video: the whole piece', file: 'Example piece', why: null }] }]);
    });

    it('each said whole, beginning with the word on it', () => {
        expect(offers(PIECE).slice(0, 3).map((o) => o.name)).toEqual([
            'Video: the whole piece, with all the parts',
            'Alone: a video of "Drum" by itself, in time with the piece',
            'Without: a video of the whole piece, without the sound of "Drum"',
        ]);
        for (const o of offers(PIECE)) expect(o.name.startsWith(`${o.word}: `)).toBe(true);
    });
});

describe('what each file is called', () => {
    it('by the piece, and by the part it is of', () => {
        expect(files(PIECE)).toEqual([
            'Example piece',
            'Example piece - Drum alone', 'Example piece - without Drum',
            'Example piece - Tune alone', 'Example piece - without Tune',
            'Example piece - Bells alone', 'Example piece - without Bells',
            'Example piece - Fruit alone', 'Example piece - without Fruit',
        ]);
    });

    it('with what a file name cannot hold taken out, and a part whose name comes to nothing by its lane', () => {
        const odd = { ...called('Hand drum: "slow"', '???', 'Bells/chimes'), title: 'Year 3/4: "Samba"?' };
        expect(files(odd)).toEqual([
            'Year 3 4 Samba',
            'Year 3 4 Samba - Hand drum slow alone', 'Year 3 4 Samba - without Hand drum slow',
            'Year 3 4 Samba - Part 2 alone', 'Year 3 4 Samba - without Part 2',
            'Year 3 4 Samba - Bells chimes alone', 'Year 3 4 Samba - without Bells chimes',
        ]);
    });

    it('two parts whose names come out the same are told apart by the number of their lane, whatever the others are called', () => {
        expect(files(called('Drum', 'Drum?', 'Bells')).filter((f) => f.endsWith('alone'))).toEqual(['1 Drum', '2 Drum', '3 Bells'].map((n) => `Example piece - ${n} alone`));
        // As a computer has them that does not tell large letters from small; one already called by a number; one by its lane.
        for (const names of [['Drum', 'drum'], ['Drum', 'Drum?', '1 Drum', '2 Drum'], ['?', 'Part 1'], ['Éclair', 'éclair']]) {
            const made = files(called(...names)).map((f) => f.toLowerCase());
            expect(new Set(made).size, names.join(', ')).toBe(1 + 2 * names.length);
        }
        // And with no two the same, by their own names alone.
        expect(files(called('Drum 1', 'Drum 2'))[1]).toBe('Example piece - Drum 1 alone');
    });
});

describe('what cannot be made, and why', () => {
    const KAZOO = 'There is no instrument called "kazoo" to play "Drum".';

    it('a sound this version has not got: every file it would be heard in', () => {
        expect(off(changed({ [DRUM]: sounding({ voice: 'kazoo' }) }))).toEqual({ all: KAZOO, 'Drum alone': KAZOO, 'without Tune': KAZOO, 'without Bells': KAZOO, 'without Fruit': KAZOO });
        // Where the part is silent in the piece, only its own: that is asked for by name, and it is heard in it.
        expect(off(changed({ [DRUM]: sounding({ voice: 'kazoo', muted: true }) }))).toEqual({ 'Drum alone': KAZOO });
        // While another part is heard alone, Drum is not in the whole piece; but it is in the piece without another part.
        expect(off(changed({ [DRUM]: sounding({ voice: 'kazoo' }), [TUNE]: sounding({ solo: true }) }))).toEqual({ 'Drum alone': KAZOO, 'without Tune': KAZOO, 'without Bells': KAZOO, 'without Fruit': KAZOO });
    });

    it('a lane that cannot show its part: every file it would be seen in, the piece without its sound too', () => {
        const odd = changed({ [TUNE]: () => ({ shown: { as: 'cards', set: 'rhythm' } }) });
        const why = partProblems(odd)[0].message;
        expect(why).toContain('"Tune"');
        expect(off(odd)).toEqual({ all: why, 'Tune alone': why, 'without Drum': why, 'without Tune': why, 'without Bells': why, 'without Fruit': why });
    });

    it('the piece without a part that is the only one heard', () => {
        const only = changed({ [TUNE]: SILENT, [BELLS]: SILENT, [FRUIT]: SILENT });
        expect(off(only)).toEqual({ 'without Drum': 'No part is heard with "Drum" left out.' });
        // A silent part is still heard by itself, as it is on the page. One whose level is nothing is not.
        expect(off(changed({ [DRUM]: sounding({ volume: 0 }) }))).toEqual({ 'Drum alone': '"Drum" makes no sound. Choose how loud it is, in its settings.' });
    });

    it('the whole piece is made as it is, though every part of it is silent', () => {
        const all = changed({ [DRUM]: SILENT, [TUNE]: SILENT, [BELLS]: SILENT, [FRUIT]: SILENT });
        expect(Object.keys(off(all))).toEqual(['without Drum', 'without Tune', 'without Bells', 'without Fruit']);
    });

    it('and it is so: what is offered has its sound and every lane it shows, and what is not would have been without one', () => {
        const pieces = [
            PIECE,
            changed({ [DRUM]: sounding({ voice: 'kazoo' }) }),
            changed({ [DRUM]: sounding({ voice: 'kazoo', muted: true }), [BELLS]: sounding({ solo: true }) }),
            changed({ [TUNE]: () => ({ shown: { as: 'cards', set: 'rhythm' } }), [FRUIT]: SILENT }),
        ];
        for (const arr of pieces) {
            const mixer = mixerOf(arr), lanes = lanesOfPiece(arr).lanes;
            for (const { make: { hear }, file, why } of offers(arr)) {
                const seen = lanes.filter((l) => hear === null || 'without' in hear || l.id === hear.only);
                let said: string | null = seen.find((l) => l.content === null)?.why ?? null;
                try { mixer.mix(hear); } catch (e) { said ??= (e as Error).message; }
                expect(why, file).toBe(said);
            }
        }
    });
});
