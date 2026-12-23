// The cards in a round's or a canon's lane (src/runtime/lane-cards.ts; KD28): every card in a row is one size. Here:
// the shape a lane's cards take from the song's tiles; a card's size from the lane's height, the frame's width, the
// lane's label and how many cards the style shows; the gap as a share of a card; and a picture fitted inside a card
// in its own shape. What the frames then show is in test/e2e/known-defects/result-exports.spec.ts.
import { describe, expect, it } from 'vitest';
import { contrast } from '../../src/notation/stave';
import { VOICE_COLORS } from '../../src/ui/voice-colours';
import {
    LANE_CLEAR, LANE_EDGE, LANE_GAP, LANE_GAP_AT, LANE_PAD, LANE_RING, LANE_SHAPES, LANE_WASH, RING_CONTRAST, RING_OVER, laneCardShape,
    laneCards, laneColour, pictureInCard, ringColour, type LaneRow,
} from '../../src/runtime/lane-cards';

/** A card made for a picture 0.77 as wide as it is tall, with a twentieth of its height as padding all round: its own shape. */
const CARD = 0.77 * 0.9 + 0.1;
/** A lane of a three-voice canon in a frame 1280 by 720, as a new project's style has it; the label ends 150 pixels in. */
const row = (over: Partial<LaneRow> = {}): LaneRow => ({
    frameWidth: 1280, laneHeight: 240, scale: 2, labelEnd: 150, shape: 0.77,
    nextCount: 2, prevCount: 1, spacing: LANE_GAP_AT, tileScale: 1.1, ...over,
});

describe('the shape of a lane\'s cards', () => {
    it('is the shape most of the song\'s tiles are: the middle one of them', () => {
        expect(laneCardShape([0.77, 0.77, 0.77, 0.77])).toBe(0.77);
        // One wide tile among tall ones does not move it; nor does one tall one among squares.
        expect(laneCardShape([0.77, 1.4, 0.77, 0.77, 0.77])).toBe(0.77);
        expect(laneCardShape([1, 1, 0.5, 1])).toBe(1);
        // Of an even number, the lower of the two in the middle: one of the tiles' own shapes, never one between.
        expect(laneCardShape([0.8, 1.2])).toBe(0.8);
        expect(laneCardShape([1.2, 0.8, 1.0, 0.9])).toBe(0.9);
        // The order the tiles come in is nothing to it.
        expect(laneCardShape([1.3, 0.7, 1.0])).toBe(laneCardShape([0.7, 1.0, 1.3]));
    });

    it('is never narrower than 2:3 or wider than 3:2, however long and thin the tiles are', () => {
        expect(LANE_SHAPES).toEqual({ narrowest: 2 / 3, widest: 3 / 2 });
        expect(laneCardShape([0.2, 0.2, 0.2])).toBe(2 / 3);
        expect(laneCardShape([4, 4, 4])).toBe(3 / 2);
        expect(laneCardShape([2 / 3])).toBe(2 / 3);
        expect(laneCardShape([3 / 2])).toBe(3 / 2);
    });

    it('leaves out a shape that is not a size at all, and is square for a song with none', () => {
        expect(laneCardShape([])).toBe(1);
        expect(laneCardShape([NaN, Infinity, 0, -1])).toBe(1);
        expect(laneCardShape([NaN, 0.9, 0, 0.9, Infinity])).toBe(0.9);
    });
});

describe('the size of every card in a lane', () => {
    it('is as tall as the lane with a clear margin above and below, the ring within it (KD67)', () => {
        const card = laneCards(row());
        expect(LANE_CLEAR).toBe(0.06);
        expect(card.ring).toBe(LANE_RING * 2);
        // 240 less 6% above and below, less the ring: 205.2.
        expect(card.height).toBeCloseTo(240 * 0.88 - 6, 9);
        expect(card.height + card.ring).toBeLessThanOrEqual(240 * (1 - 2 * LANE_CLEAR) + 1e-9);
        // Its shape is its picture's with the padding all round: 0.793 for a picture of 0.77, and square for a square one.
        expect(card.width).toBeCloseTo(card.height * CARD, 9);
        expect(CARD).toBeCloseTo(0.793, 9);
        const square = laneCards(row({ shape: 1 }));
        expect(square.width).toBeCloseTo(square.height, 9);
    });

    it('is the same for every lane of a frame: nothing about a card says which card it is', () => {
        // The function is not told which card is in focus, or which lane it is drawing: one answer for the row.
        expect(laneCards(row())).toEqual(laneCards(row()));
        expect(Object.keys(laneCards(row())).sort()).toEqual(['height', 'pad', 'ring', 'step', 'width']);
    });

    it('is no wider than leaves every card after the one in focus whole in the frame', () => {
        // Two voices: the lane would allow 310.8 tall, 246.5 wide. Two cards after the middle one, with their gaps
        // and half a card, must fit in half the frame less the edge: (640 - 16) / (2 x 1.12 + 0.5) = 227.7 wide.
        const card = laneCards(row({ laneHeight: 360 }));
        expect(card.width).toBeCloseTo(624 / 2.74, 6);
        expect(card.height).toBeCloseTo(624 / 2.74 / CARD, 6);
        const lastRight = 640 + 2 * card.step + card.width / 2;
        expect(lastRight).toBeCloseTo(1280 - LANE_EDGE * 2, 6);
        // With no cards after it, the frame's edge is no limit: the lane's height is.
        expect(laneCards(row({ laneHeight: 360, nextCount: 0 })).height).toBeCloseTo(360 * 0.88 - 6, 9);
    });

    it('is no wider than leaves every card before the one in focus clear of the lane\'s label', () => {
        // Three cards before: (640 - 150 - 16) / (3 x 1.12 + 0.5) = 122.8 wide, and the first begins where the edge allows.
        const card = laneCards(row({ prevCount: 3 }));
        expect(card.width).toBeCloseTo(474 / 3.86, 6);
        expect(640 - 3 * card.step - card.width / 2).toBeCloseTo(150 + LANE_EDGE * 2, 6);
        // A longer label leaves less room, and the cards are smaller for it.
        expect(laneCards(row({ prevCount: 3, labelEnd: 250 })).width).toBeCloseTo(374 / 3.86, 6);
        // The side with less room decides, whichever it is.
        expect(laneCards(row({ prevCount: 3, nextCount: 4 })).width).toBeCloseTo(Math.min(474 / 3.86, 624 / 4.98), 6);
        expect(laneCards(row({ prevCount: 1, nextCount: 4, laneHeight: 360 })).width).toBeCloseTo(624 / 4.98, 6);
    });

    it('is never larger than the conveyor\'s own main tile, so the row grows with the frame', () => {
        // One lane as tall as the frame would allow 627.6: the conveyor's tile at 1.1 is 244 units, 488 pixels here.
        const card = laneCards(row({ laneHeight: 720, nextCount: 0, prevCount: 0 }));
        expect(card.height).toBeCloseTo((200 * 1.1 + 24) * 2, 9);
        // With the style's main tile at its smallest ("Main tile", Size), the cards are small: half the size is 124 units.
        expect(laneCards(row({ laneHeight: 720, nextCount: 0, prevCount: 0, tileScale: 0.5 })).height).toBeCloseTo(124 * 2, 9);
        // And in a lane of two voices too, where the lane would allow 310.8. (A lane of three or more is shorter than
        // the smallest size the style offers, so there the lane always decides.)
        expect(laneCards(row({ laneHeight: 360, tileScale: 0.5 })).height).toBeCloseTo(124 * 2, 9);
        expect(laneCards(row({ tileScale: 0.5 })).height).toBeCloseTo(240 * 0.88 - 6, 9);
        // Twice the frame, twice the card.
        const half = laneCards(row({ frameWidth: 640, laneHeight: 120, scale: 1, labelEnd: 75 }));
        expect(laneCards(row()).height).toBeCloseTo(half.height * 2, 9);
        expect(laneCards(row()).step).toBeCloseTo(half.step * 2, 9);
    });

    it('keeps the gap between cards a share of a card\'s width, whatever the frame and however many lanes', () => {
        expect([LANE_GAP, LANE_GAP_AT]).toEqual([0.12, 150]);
        for (const laneHeight of [90, 120, 180, 240, 360]) {
            for (const frameWidth of [640, 1280, 1920]) {
                const card = laneCards(row({ laneHeight, frameWidth, scale: frameWidth / 640, labelEnd: frameWidth * 0.12 }));
                expect((card.step - card.width) / card.width, `${frameWidth} wide, a lane ${laneHeight} tall`).toBeCloseTo(0.12, 9);
            }
        }
    });

    it('takes a wider or a narrower gap from the style\'s "Gap between tiles", and smaller cards where the wider gap needs the room', () => {
        const wider = laneCards(row({ spacing: 300 }));
        expect((wider.step - wider.width) / wider.width).toBeCloseTo(0.24, 9);
        const narrower = laneCards(row({ spacing: 100 }));
        expect((narrower.step - narrower.width) / narrower.width).toBeCloseTo(0.08, 9);
        // Two voices, where the width decides: a gap twice as wide leaves (640 - 16) / (2 x 1.24 + 0.5) for a card.
        expect(laneCards(row({ laneHeight: 360, spacing: 300 })).width).toBeCloseTo(624 / 2.98, 6);
    });

    it('has a padding and a corner in proportion to the card, and is no size at all where there is no room', () => {
        const card = laneCards(row());
        expect(card.pad).toBeCloseTo(card.height * LANE_PAD, 9);
        expect(LANE_PAD).toBe(0.05);
        // A lane too short for its ring and margins, and a label that leaves nothing: nothing is drawn, not a card inside out.
        expect(laneCards(row({ laneHeight: 4 }))).toMatchObject({ width: 0, height: 0, step: 0 });
        expect(laneCards(row({ labelEnd: 700 }))).toMatchObject({ width: 0, height: 0 });
        // A count below nothing is none.
        expect(laneCards(row({ nextCount: -3, prevCount: -1 }))).toEqual(laneCards(row({ nextCount: 0, prevCount: 0 })));
    });
});

describe('a picture in a card', () => {
    const card = laneCards(row());      // 162.7 by 205.2, with 10.26 of padding
    const inside = { width: card.width - 2 * card.pad, height: card.height - 2 * card.pad };

    it('of the shape the cards are made for fills the card\'s inside, with the same padding on every side', () => {
        const drawn = pictureInCard(card, 770, 1000);
        expect(drawn.width).toBeCloseTo(inside.width, 6);
        expect(drawn.height).toBeCloseTo(inside.height, 6);
        expect((card.width - drawn.width) / 2).toBeCloseTo((card.height - drawn.height) / 2, 6);
        expect((card.width - drawn.width) / 2).toBeCloseTo(card.pad, 6);
    });

    it('of another shape is drawn in its own shape, as large as fits: never stretched to the card', () => {
        // Square, in a tall card: as wide as the inside, and as tall as it is wide.
        const square = pictureInCard(card, 240, 240);
        expect(square.width).toBeCloseTo(inside.width, 6);
        expect(square.height).toBeCloseTo(inside.width, 6);
        // Wide: as wide as the inside, and less tall.
        const wide = pictureInCard(card, 400, 200);
        expect(wide.width).toBeCloseTo(inside.width, 6);
        expect(wide.width / wide.height).toBeCloseTo(2, 9);
        // Very tall: as tall as the inside, and narrower.
        const tall = pictureInCard(card, 100, 400);
        expect(tall.height).toBeCloseTo(inside.height, 6);
        expect(tall.width / tall.height).toBeCloseTo(0.25, 9);
        for (const p of [square, wide, tall]) {
            expect(p.width).toBeLessThanOrEqual(inside.width + 1e-9);
            expect(p.height).toBeLessThanOrEqual(inside.height + 1e-9);
        }
    });

    it('is made larger as readily as smaller: a small picture fills its card too', () => {
        const small = pictureInCard(card, 20, 20);
        expect(small.width).toBeCloseTo(inside.width, 6);
    });
});

describe('the ring round the card in focus', () => {
    /** A new project's frame: the style's own background. */
    const PALE = '#f0f8ff';
    /**
     * Of the 864 pairs below (216 backgrounds, four voices): how many rings are not the voice's own colour, and how many
     * of those are lighter, and darker. Most are: a strong colour seldom stands out 3 to 1 from a frame of middling
     * strength, which is why a new project's frame is pale.
     */
    const COUNTS = [732, 248, 484];
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

    it('is washed over: a lane is its frame\'s background with six parts in a hundred of the voice\'s colour', () => {
        expect(LANE_WASH).toBe(0.06);
        // Voice 1 on the style's own background: 240 + (79 - 240) x 0.06 = 230.3, and so on.
        expect(laneColour('#4f46e5', PALE)).toBe('#e6edfd');
        expect(laneColour('#000000', '#ffffff')).toBe('#f0f0f0');
        expect(laneColour('#ffffff', '#000000')).toBe('#0f0f0f');
        expect(laneColour('green', PALE)).toBeNull();
        expect(laneColour('#4f46e5', 'white')).toBeNull();
    });

    it('stands out 3 to 1 from its lane for every voice, where two of the voices\' own colours do not', () => {
        expect([RING_CONTRAST, RING_OVER]).toEqual([3, 0.05]);
        // What the voices' own colours measure against their lanes on the style's own background (the stave module's
        // contrast, so that this one's arithmetic is not checked against itself).
        const own = VOICE_COLORS.map((tint) => contrast(tint, laneColour(tint, PALE) as string));
        expect(own.map((c) => +c.toFixed(2))).toEqual([5.36, 3.38, 2.89, 2.79]);
        const rings = VOICE_COLORS.map((tint) => ringColour(tint, PALE));
        // Voices 1 and 2 keep their own colour. Voices 3 and 4 are one and two steps darker: the same colour with
        // 4% and 8% less of each channel.
        expect(rings).toEqual(['#4f46e5', '#ea4335', '#159c47', '#c86d06']);
        const now = rings.map((ring, v) => contrast(ring, laneColour(VOICE_COLORS[v], PALE) as string));
        expect(now.map((c) => +c.toFixed(2))).toEqual([5.36, 3.38, 3.13, 3.26]);
    });

    it('is no darker than it needs to be: one step less would not stand out', () => {
        for (const v of [2, 3]) {
            const tint = channels(VOICE_COLORS[v]), ring = channels(ringColour(VOICE_COLORS[v], PALE));
            const lane = laneColour(VOICE_COLORS[v], PALE) as string;
            // The share of the way to black it went, from its strongest channel; the step before it.
            const strongest = tint.indexOf(Math.max(...tint));
            const steps = Math.round((1 - ring[strongest] / tint[strongest]) * 25);
            expect(steps, `voice ${v + 1}`).toBeGreaterThan(0);
            const before = '#' + tint.map((c) => Math.round(c * (1 - (steps - 1) / 25)).toString(16).padStart(2, '0')).join('');
            expect(contrast(before, lane), `voice ${v + 1}, one step less`).toBeLessThan(RING_CONTRAST + RING_OVER);
        }
    });

    it('keeps the voice\'s colour: darker by the same share in every channel', () => {
        // The amber, two steps darker: 92% of each channel, to the nearest whole number.
        const tint = channels(VOICE_COLORS[3]), ring = channels(ringColour(VOICE_COLORS[3], PALE));
        expect(ring).toEqual(tint.map((c) => Math.round(c * 0.92)));
        // The green, one step: 96%.
        expect(channels(ringColour(VOICE_COLORS[2], PALE))).toEqual(channels(VOICE_COLORS[2]).map((c) => Math.round(c * 0.96)));
        // On a dark frame the indigo goes towards white by the same rule: each channel a share of the way to 255.
        const dark = channels(ringColour(VOICE_COLORS[0], '#1a1a2e')), indigo = channels(VOICE_COLORS[0]);
        const share = (dark[0] - indigo[0]) / (255 - indigo[0]);
        expect(share).toBeGreaterThan(0);
        expect(dark).toEqual(indigo.map((c) => Math.round(c + (255 - c) * Math.round(share * 25) / 25)));
    });

    it('stands out on any background a teacher picks: darker on a light frame, lighter on a dark one', () => {
        const levels = ['00', '33', '66', '99', 'cc', 'ff'];
        let changed = 0, lighter = 0, darker = 0;
        for (const r of levels) for (const g of levels) for (const b of levels) {
            const background = `#${r}${g}${b}`;
            for (const tint of VOICE_COLORS) {
                const ring = ringColour(tint, background);
                const lane = laneColour(tint, background) as string;
                expect(contrast(ring, lane), `${tint} on ${background}`).toBeGreaterThanOrEqual(RING_CONTRAST);
                // A colour that stands out with room to spare is left as it is; one that does not is changed.
                if (contrast(tint, lane) >= RING_CONTRAST + 2 * RING_OVER) expect(ring, `${tint} on ${background} already stands out`).toBe(tint);
                if (contrast(tint, lane) < RING_CONTRAST) expect(ring, `${tint} on ${background} does not stand out`).not.toBe(tint);
                // A shade of the voice's colour, never plain black or white: there is always a shade that does.
                expect(['#000000', '#ffffff'], `${tint} on ${background}`).not.toContain(ring);
                if (ring !== tint) {
                    changed++;
                    const sum = (hex: string) => channels(hex).reduce((a, c) => a + c, 0);
                    if (sum(ring) > sum(tint)) lighter++; else darker++;
                }
            }
        }
        expect([changed, lighter, darker]).toEqual(COUNTS);
        // On a dark blue frame the indigo is too dark to see and is made lighter; on white the amber is made darker.
        expect(ringColour('#4f46e5', '#1a1a2e')).toBe('#645ce8');
        expect(ringColour('#d97706', '#ffffff')).toBe('#d07206');
        // On a frame of middling strength each ring is a deep shade of its voice's colour: half, a third, a quarter of it.
        expect(VOICE_COLORS.map((tint) => ringColour(tint, '#808080'))).toEqual(['#292477', '#5e1b15', '#083b1b', '#4e2b02']);
        // On black the indigo stands out as it is (3.2 to 1), and on white the green does (3.1 to 1).
        expect(ringColour('#4f46e5', '#000000')).toBe('#4f46e5');
        expect(ringColour('#16a34a', '#ffffff')).toBe('#16a34a');
    });

    it('gives a colour that is not written #rrggbb back as it is', () => {
        expect(ringColour('green', PALE)).toBe('green');
        expect(ringColour('#16a34a', 'aliceblue')).toBe('#16a34a');
        expect(ringColour('#16a34a', '#fff')).toBe('#16a34a');
        expect(ringColour(' #16a34a', PALE)).toBe(' #16a34a');
        // Capitals are the same colour.
        expect(ringColour('#16A34A', '#F0F8FF')).toBe('#159c47');
    });
});
