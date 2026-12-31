// A piece as its videos show it (src/ensemble/film.ts), beat by beat: which part a video is of, and which lines of it are
// shown; the whole band as the page's own lanes, with a sign on what is not heard and a ring round the part it is made
// without; one part by itself, its name over its lines; the count-in, counted up; and the pictures it needs before its
// first frame. And the clock that Play and a video share: a frame shows the beat that is heard in its middle.
//
// The lanes themselves are tested with their drawing (test/unit/lanes-parts.test.ts). Here each time they are asked for is
// recorded, with what was asked, and they are drawn, so that the pictures they want are known.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILM, aloneIn, cardsOfFilm, drawFilm, linesShown } from '../../src/ensemble/film';
import { cardsOfPiece, frameOf } from '../../src/ensemble/frame';
import { INK, drawHeading, drawParts, partHue, partsGeometryOf, strongOf, washOf, type PartsFrame, type Picture } from '../../src/lanes/draw';
import { partsPageBeats } from '../../src/lanes/layout';
import { beatOfFrame, countedAs, lengthOf, type Arrangement, type Hear } from '../../src/music/arrangement';
import { playFrom } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { duplicatePart, setCountIn, setShown, setTempo, setWhenShorter, type Edit } from '../../src/teach/arrangement-edit';
import { recorder, type Call } from './recording-context';

// The stave and the line are drawn with Path2D, which node has not got: what they are asked to draw is only recorded.
vi.mock('../../src/notation/stave-page', async (real) => ({
    ...await real<typeof import('../../src/notation/stave-page')>(),
    paintScene: vi.fn(),
}));
vi.mock('../../src/notation/rhythm-line', async (real) => ({
    ...await real<typeof import('../../src/notation/rhythm-line')>(),
    paintLine: vi.fn(),
}));
// The lanes and the heading are drawn as they are, and each time stands among the context's calls, in its place.
vi.mock('../../src/lanes/draw', async (real) => {
    const m = await real<typeof import('../../src/lanes/draw')>();
    type Marked = { lanes: (w: number, h: number, frame: unknown) => void; heading: (...what: unknown[]) => void };
    return {
        ...m,
        drawParts: vi.fn((...[ctx, w, h, frame]: Parameters<typeof m.drawParts>) => { (ctx as unknown as Marked).lanes(w, h, frame); m.drawParts(ctx, w, h, frame); }),
        drawHeading: vi.fn((...[ctx, ...what]: Parameters<typeof m.drawHeading>) => { (ctx as unknown as Marked).heading(...what); m.drawHeading(ctx, ...what); }),
    };
});
beforeEach(() => { vi.mocked(drawParts).mockClear(); vi.mocked(drawHeading).mockClear(); });

const done = (edit: Edit): Arrangement => { if (edit.ok === false) throw new Error(edit.why); return edit.arr; };
/** The example: a drum on one line that repeats, a tune on the stave, bells that come in on beat 5, and fruit that has finished after beat 4. */
const PIECE = demoArrangement();
const [DRUM, TUNE, BELLS, FRUIT] = PIECE.parts.map((p) => p.id);
/** One part of it as a piece of its own. */
const onlyPart = (id: string): Arrangement => ({ ...PIECE, parts: PIECE.parts.filter((p) => p.id === id) });

/** The piece with one of its parts silent in it. */
const muted = (arr: Arrangement, id: string): Arrangement => ({ ...arr, parts: arr.parts.map((p) => (p.id === id ? { ...p, sound: { ...p.sound, muted: true } } : p)) });

const picture = (name: string): Picture => ({ image: { name } as unknown as CanvasImageSource, width: 640, height: 640 });
const NOT_HEARD = picture('not heard');

interface Film { readonly calls: readonly Call[]; readonly cards: readonly string[]; readonly lanes: readonly { readonly at: number; readonly w: number; readonly h: number; readonly frame: PartsFrame }[] }
/** A film's picture at a beat, drawn: every call it made, the cards it drew, and each time the lanes were drawn. */
function film(arr: Arrangement, hear: Hear, beat: number): Film {
    const r = recorder(), nameOf = (image: unknown) => (image as { name: string }).name;
    drawFilm(r.ctx, arr, hear, beat, { background: '#ffffff', card: (id) => picture(`card:${id}`), icon: (section) => picture(`icon:${section}`), notHeard: NOT_HEARD });
    expect([r.open(), r.unmatched()], 'every state that was saved is put back').toEqual([0, 0]);
    return {
        calls: r.calls,
        cards: r.calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:')).map((c) => nameOf(c.args[0]).slice(5)),
        lanes: r.calls.flatMap((c, at) => (c.name === 'lanes' ? [{ at, w: c.args[0] as number, h: c.args[1] as number, frame: c.args[2] as PartsFrame }] : [])),
    };
}
/** The number on the count-in's disc: the one text written in a circle's middle, large. */
const numberOf = (f: Film) => {
    const last = f.lanes.at(-1)!.at;
    return f.calls.slice(last).filter((c) => c.name === 'fillText' && /^\d+$/.test(String(c.args[0]))).map((c) => ({ said: String(c.args[0]), x: c.args[1] as number, y: c.args[2] as number, px: Number(/([\d.]+)px/.exec(String(c.state.font))![1]) }));
};
/** The circles drawn after the lanes: where, how wide, and whether each was filled. */
const circlesOf = (f: Film) => f.calls.slice(f.lanes.at(-1)!.at)
    .filter((c) => c.name === 'stroke' && c.path.length === 1 && c.path[0].op === 'arc')
    .map((c) => { const [x, y, r] = c.path[0].args; return { x, y, r }; });

describe('which part a video is of', () => {
    it('the whole band, but where one part is heard alone, or a piece has only one', () => {
        expect(aloneIn(PIECE, null)).toBeNull();
        expect(aloneIn(PIECE, { without: TUNE })).toBeNull();
        expect(PIECE.parts.map((p) => aloneIn(PIECE, { only: p.id }))).toEqual([0, 1, 2, 3]);
        expect(aloneIn(onlyPart(BELLS), null)).toBe(0);
        expect(aloneIn(onlyPart(BELLS), { only: BELLS })).toBe(0);
    });
});

describe('the lines that a part by itself shows', () => {
    it('two of them: the one being played keeps still, and the other turns to what comes after it once it has been played', () => {
        // Sixteen beats, four to a line.
        const shown = Array.from({ length: 17 }, (_, beat) => linesShown(beat, 4, 16).join(' '));
        expect(shown).toEqual([...Array(4).fill('0 1'), ...Array(4).fill('2 1'), ...Array(4).fill('2 3'), ...Array(4).fill('2 3'), '2 3']);
        expect(linesShown(-1, 4, 16)).toEqual([0, 1]);
    });
    it('and one where the piece has no more', () => {
        for (const beat of [-3, 0, 2, 3, 4]) expect(linesShown(beat, 4, 3)).toEqual([0]);
        expect(linesShown(0, 4, 4)).toEqual([0]);
        expect(linesShown(0, 4, 5)).toEqual([0, 1]);
    });
    it('at every length: what is played is shown, was there on the beat before, in the same place, and nothing is shown twice or past the end', () => {
        for (let perLine = 2; perLine <= 8; perLine++) for (let beats = perLine + 1; beats <= 64; beats++) {
            const lines = Math.ceil(beats / perLine);
            for (let beat = 0; beat <= beats; beat++) {
                const now = linesShown(beat, perLine, beats), before = linesShown(beat - 1, perLine, beats), on = Math.min(Math.floor(beat / perLine), lines - 1);
                if (now.length !== 2 || now[0] === now[1] || !now.includes(on) || before.indexOf(on) !== now.indexOf(on) || now.some((line) => line < 0 || line >= lines)) {
                    expect({ perLine, beats, beat, before, now }).toBe('one line kept, and another');
                }
            }
        }
    });
});

describe('the whole band', () => {
    const drawnOnce = (f: Film) => { expect(f.lanes).toHaveLength(1); return f.lanes[0]; };
    const plain = (frame: PartsFrame) => JSON.parse(JSON.stringify({ ...frame, lanes: frame.lanes.map(({ head, ...lane }) => ({ ...lane, signed: head.sign !== undefined })) }));

    it('is the page\'s own lanes, the size of the video, at the beat it is on', () => {
        for (let beat = 0; beat < lengthOf(PIECE); beat++) {
            const { w, h, frame } = drawnOnce(film(PIECE, null, beat));
            expect([w, h]).toEqual([FILM.width, FILM.height]);
            const page = frameOf(PIECE, beat, { background: '#ffffff', card: () => undefined, icon: () => undefined });
            expect(plain(frame)).toEqual({ ...plain(page), over: false });
        }
    });
    it('nothing is lit in the count-in, nor once the piece is over, when its last page stays', () => {
        for (const beat of [-4, -2, -1]) expect(drawnOnce(film(PIECE, null, beat)).frame).toMatchObject({ beat: -1, over: false });
        expect(drawnOnce(film(PIECE, null, lengthOf(PIECE))).frame).toMatchObject({ beat: lengthOf(PIECE), over: true });
    });
    it('the parts that are not heard have a sign on their heads: one muted in the piece, in every video of the band; and the one it is made without', () => {
        const signed = (arr: Arrangement, hear: Hear) => drawnOnce(film(arr, hear, 0)).frame.lanes.map((lane) => (lane.head.sign === undefined ? '' : (lane.head.sign.image as unknown as { name: string }).name));
        const quiet = muted(PIECE, FRUIT);
        expect(signed(PIECE, null)).toEqual(['', '', '', '']);
        expect(signed(quiet, null)).toEqual(['', '', '', 'not heard']);
        expect(signed(PIECE, { without: TUNE })).toEqual(['', 'not heard', '', '']);
        expect(signed(quiet, { without: TUNE })).toEqual(['', 'not heard', '', 'not heard']);
    });
    it('a ring, in the lane\'s own colour, goes round the part that it is made without, inside its lane; and round no other, a muted one neither', () => {
        const rings = (f: Film) => f.calls.filter((c) => c.name === 'strokeRect').map((c) => { const [x, y, width, height] = c.args as number[]; return { x, y, width, height, style: c.state.strokeStyle, line: c.state.lineWidth as number }; });
        for (const [i, id] of [DRUM, TUNE, BELLS, FRUIT].entries()) {
            const f = film(PIECE, { without: id }, 0), its = rings(f), { rect } = partsGeometryOf(FILM.width, FILM.height, f.lanes[0].frame).areas[i];
            expect(its, id).toHaveLength(1);
            expect(its[0].style).toBe(strongOf(partHue(i)));
            // Its outer edge is the lane's own, on every side.
            const half = its[0].line / 2;
            expect(its[0].line).toBeGreaterThanOrEqual(4);
            expect([its[0].x - half, its[0].y - half, its[0].width + 2 * half, its[0].height + 2 * half].map((v) => Math.round(v * 1000) / 1000)).toEqual([rect.x, rect.y, rect.width, rect.height].map((v) => Math.round(v * 1000) / 1000));
            // Over the lanes, which would cover it.
            expect(f.calls.findIndex((c) => c.name === 'strokeRect')).toBeGreaterThan(f.lanes[0].at);
        }
        expect(rings(film(PIECE, null, 0))).toEqual([]);
        expect(rings(film(muted(PIECE, FRUIT), null, 0))).toEqual([]);
    });
});

describe('one part by itself', () => {
    it('is its lane alone, on two lines of half a page each, one over the other, and nothing beside them', () => {
        for (const [i, id] of [DRUM, TUNE, BELLS, FRUIT].entries()) {
            const f = film(PIECE, { only: id }, 5);
            expect(f.lanes.map(({ w, h, frame }) => ({ w, h, lanes: frame.lanes.map((l) => l.name), page: frame.page, beat: frame.beat, heads: frame.fit?.heads, beats: frame.fit?.beats })), id)
                .toEqual([0, 1].map((page) => ({ w: FILM.width, h: 320, lanes: [PIECE.parts[i].name], page, beat: 5, heads: false, beats: 4 })));
            // Each is drawn in its own strip and cut to it: the heading over the two of them, and the frame filled.
            const tops = f.lanes.map(({ at }) => { const moved = f.calls.slice(0, at).filter((c) => c.name === 'translate').at(-1)!; return moved.args[1]; });
            expect(tops).toEqual([80, 400]);
            for (const { at } of f.lanes) expect(f.calls[at].state.clips).toEqual([[{ op: 'rect', args: [0, 0, FILM.width, 320] }]]);
        }
    });
    it('has its name over the lines, in its lane\'s colour from top to foot, drawn over what is under it', () => {
        const f = film(PIECE, { only: BELLS }, 0), at = f.calls.findIndex((c) => c.name === 'heading');
        const [rect, foot, lane, ground] = f.calls[at].args as [unknown, number, PartsFrame['lanes'][number], string];
        expect(rect).toEqual({ x: 0, y: 0, width: FILM.width, height: 80 });
        expect([foot, lane.name, lane.hue, ground]).toEqual([FILM.height, 'Bells', partHue(2), '#ffffff']);
        expect(at).toBeGreaterThan(f.lanes.at(-1)!.at);
        // The first thing drawn is its ground, over the whole of the picture.
        const first = f.calls.find((c) => c.name === 'fillRect')!;
        expect([first.args, first.state.fillStyle]).toEqual([[0, 0, FILM.width, FILM.height], washOf('#ffffff', partHue(2))]);
    });
    it('keeps its place in the piece: what it waits, and when it has finished, are what its lane in the band has', () => {
        const alone = film(PIECE, { only: BELLS }, 0).lanes[0].frame, band = film(PIECE, null, 0).lanes[0].frame;
        const { from, to, repeats, beats } = alone.lanes[0];
        expect({ from, to, repeats, beats }).toEqual((({ from, to, repeats, beats }) => ({ from, to, repeats, beats }))(band.lanes[2]));
        expect([alone.beats, alone.time]).toEqual([band.beats, band.time]);
    });
    it('a piece of one part, however it is asked for, is that part by itself; of one line, in the middle under its name', () => {
        const whole = film(onlyPart(TUNE), null, 0), asked = film(onlyPart(TUNE), { only: TUNE }, 0);
        expect(whole.lanes).toHaveLength(2);
        expect(whole.calls.map(({ name, args }) => [name, args.filter((a) => typeof a !== 'object')])).toEqual(asked.calls.map(({ name, args }) => [name, args.filter((a) => typeof a !== 'object')]));
        const short = film(onlyPart(FRUIT), null, 0);
        expect(lengthOf(onlyPart(FRUIT))).toBe(4);
        expect(short.lanes.map(({ frame }) => frame.page)).toEqual([0]);
        expect(short.calls.slice(0, short.lanes[0].at).filter((c) => c.name === 'translate').at(-1)!.args).toEqual([0, 80 + (720 - 80 - 320) / 2]);
    });
    it('no sign and no ring: it is heard, though it is muted in the piece', () => {
        const f = film(muted(PIECE, FRUIT), { only: FRUIT }, 0);
        expect(f.lanes[0].frame.lanes[0].head.sign).toBeUndefined();
        expect(f.calls.some((c) => c.name === 'strokeRect')).toBe(false);
    });
});

describe('the count-in of a video', () => {
    it('is counted up, as the page counts it, and never down: a number a beat, and a dot for each beat of it, filled as they go by', () => {
        for (const time of [4, 3, null] as const) for (const countIn of [1, 2, 4, 8]) {
            // A piece of one part, so that three beats in a bar, or none, are as good a time for it.
            const arr: Arrangement = { ...onlyPart(DRUM), time, countIn }, numbers = countedAs(arr);
            for (let beat = -countIn; beat < 0; beat++) {
                const f = film(arr, null, beat), counted = beat + countIn;
                expect(numberOf(f).map((n) => n.said), `${time} in a bar, ${countIn} counted, ${beat}`).toEqual([String(numbers[counted])]);
                const [disc, ...dots] = circlesOf(f);
                expect(dots).toHaveLength(countIn);
                expect(new Set(dots.map((d) => d.y)).size).toBe(1);
                expect(dots.map((d) => d.x)).toEqual([...dots.map((d) => d.x)].sort((a, b) => a - b));
                // All of them inside the disc, under the number.
                for (const d of dots) expect(Math.hypot(d.x - disc.x, d.y - disc.y) + d.r).toBeLessThan(disc.r);
                expect(dots[0].y - dots[0].r).toBeGreaterThan(numberOf(f)[0].y + numberOf(f)[0].px * 0.35);
                const filled = f.calls.slice(f.lanes.at(-1)!.at).filter((c) => c.name === 'fill' && c.state.fillStyle === INK && c.path[0]?.op === 'arc').map((c) => c.path[0].args[0]);
                expect(filled, 'as many as have been counted, from the left').toEqual(dots.slice(0, counted + 1).map((d) => d.x));
            }
        }
    });
    it('is over once the piece begins', () => {
        for (const hear of [null, { only: BELLS }] as const) for (const beat of [0, 3, lengthOf(PIECE)]) {
            expect(circlesOf(film(PIECE, hear, beat))).toEqual([]);
            expect(numberOf(film(PIECE, hear, beat)).filter((n) => n.px > 100)).toEqual([]);
        }
    });
    it('leaves how the piece begins to be read: it is over the second half of the lanes; over a part\'s second line; and under a part\'s only one', () => {
        const [band] = circlesOf(film(PIECE, null, -1)), g = partsGeometryOf(FILM.width, FILM.height, film(PIECE, null, -1).lanes[0].frame);
        expect(band.x - band.r).toBeGreaterThan((g.heads + FILM.width) / 2);
        expect(band.x + band.r).toBeLessThan(FILM.width);
        expect(band.y).toBe(FILM.height / 2);
        const [two] = circlesOf(film(PIECE, { only: TUNE }, -1));
        expect(two.y - two.r).toBeGreaterThan(400);
        expect(two.y + two.r).toBeLessThan(FILM.height);
        const [one] = circlesOf(film(onlyPart(FRUIT), null, -1));
        expect(one.y - one.r).toBeGreaterThanOrEqual(240 + 320);
        expect(one.y + one.r).toBeLessThanOrEqual(FILM.height);
    });
});

describe('the pictures a video needs before its first frame', () => {
    const inCards = done(setShown(PIECE, DRUM, { as: 'cards', set: 'syllables' }));
    const again = done(duplicatePart(inCards, BELLS));
    const PIECES: readonly (readonly [string, Arrangement])[] = [['the example', PIECE], ['its drum in cards', inCards], ['five parts', again], ['one part', onlyPart(BELLS)], ['with a part muted', muted(PIECE, FRUIT)]];
    for (const [name, arr] of PIECES) {
        it(`${name}: they are all the cards that are drawn on any beat of it, and no others`, () => {
            const hears: Hear[] = [null, ...arr.parts.flatMap(({ id }) => [{ only: id }, ...(arr.parts.length > 1 ? [{ without: id }] : [])])];
            for (const hear of hears) {
                const drawn = new Set<string>();
                for (let beat = -arr.countIn; beat <= lengthOf(arr); beat++) for (const id of film(arr, hear, beat).cards) drawn.add(id);
                const said = cardsOfFilm(arr, hear);
                expect([...said].sort(), JSON.stringify(hear)).toEqual([...drawn].sort());
                expect(new Set(said).size).toBe(said.length);
            }
        });
    }
    it('one part\'s are its own alone', () => {
        expect(cardsOfFilm(PIECE, { only: TUNE })).toEqual([]);
        expect(cardsOfFilm(PIECE, { only: FRUIT }).length).toBeLessThan(cardsOfPiece(PIECE).length);
        expect(cardsOfFilm(PIECE, { without: FRUIT })).toEqual(cardsOfFilm(PIECE, null));
    });
});

describe('the clock of a video: which beat a frame shows', () => {
    const FPS = FILM.fps;
    it('the example\'s: a count on each beat of the count-in, then each beat of the piece, then its end', () => {
        const first = new Map<number, number>();
        for (let frame = 0; frame < 320; frame++) { const beat = beatOfFrame(PIECE, frame, FPS); if (!first.has(beat)) first.set(beat, frame); }
        expect([...first]).toEqual([[-4, 0], [-3, 23], [-2, 45], [-1, 68], [0, 90], [1, 113], [2, 135], [3, 158], [4, 180], [5, 203], [6, 225], [7, 248], [8, 270]]);
    });
    it('at every tempo and every count-in, what is seen changes no more than half a frame from when Play has it heard', () => {
        const silent = { samples: new Float64Array(0), carried: () => new Float64Array(0) };
        let furthest = 0;
        for (let tempo = 40; tempo <= 160; tempo++) for (let countIn = 0; countIn <= 8; countIn++) {
            const arr = done(setCountIn(done(setTempo(PIECE, tempo)), countIn)), played = playFrom(arr, silent, -1);
            const heard = new Map([...played.counts.map(({ count, at }) => [count - 1 - countIn, at] as const), ...played.beats.map(({ beat, at }) => [beat, at] as const), [lengthOf(arr), played.ends] as const]);
            // Until every beat has been seen, or half a second past when the last of them is heard.
            let beat = NaN, seen = 0;
            for (let frame = 0; seen < heard.size && frame < (played.ends + 0.5) * FPS; frame++) {
                const now = beatOfFrame(arr, frame, FPS);
                if (now === beat) continue;
                expect(now, 'each beat after the one before, and none passed over').toBe(Number.isNaN(beat) ? 0 - countIn : beat + 1);
                furthest = Math.max(furthest, Math.abs(frame / FPS - heard.get(now)!));
                beat = now;
                seen++;
            }
            expect(seen, 'every beat, and the end').toBe(heard.size);
        }
        expect(furthest).toBeLessThanOrEqual(0.5 / FPS + 1e-9);
    });
    it('once the piece is over it stays so', () => {
        for (const frame of [270, 271, 300, 5000]) expect(beatOfFrame(PIECE, frame, FPS)).toBe(8);
    });
});

describe('what the band\'s page holds', () => {
    it('turns on the beat after its last, as the lanes do, with a part that goes on over the turn', () => {
        const long = done(setWhenShorter({ ...PIECE, ends: 16 }, TUNE, 'ostinato')), beats = partsPageBeats(4);
        expect(beats).toBe(8);
        // The page is the lanes' own to choose: none is asked for.
        for (const beat of [7, 8, 15]) expect(film(long, null, beat).lanes[0].frame).toMatchObject({ beat, beats: 16 });
        expect(film(long, null, 8).lanes[0].frame.page).toBeUndefined();
        // One part's two lines are half of it each, and take turns.
        expect([0, 4, 8, 12, 16].map((beat) => film(long, { only: TUNE }, beat).lanes.map(({ frame }) => frame.page))).toEqual([[0, 1], [2, 1], [2, 3], [2, 3], [2, 3]]);
    });
});
