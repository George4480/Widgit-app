// Where everything in a lanes frame goes (src/lanes/layout.ts): inside the frame, nothing over anything else, and in the
// rows every lane's "now" in one column, at each size a video is drawn at.
import { describe, expect, it } from 'vitest';
import {
    CARDS, LANES_STYLES, LANE_NAMES, NOW_COLUMN, RING, TIE_ROOM, cardRect, cardSlots, isLanesStyle, labelParts, labelWidth, lanesGeometry,
    type CardSlot, type LanesStyle, type Rect,
} from '../../src/lanes/layout';

/** The sizes a video is drawn at: the preview, 720p and 1080p (16:9). */
const SIZES = [[640, 360], [1280, 720], [1920, 1080]] as const;
const EPS = 1e-6;

const inside = (r: Rect, outer: Rect, slack = EPS) =>
    r.x >= outer.x - slack && r.y >= outer.y - slack && r.x + r.width <= outer.x + outer.width + slack && r.y + r.height <= outer.y + outer.height + slack;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width - EPS && b.x < a.x + a.width - EPS && a.y < b.y + b.height - EPS && b.y < a.y + a.height - EPS;
/** A card with its ring, as it is drawn when it is the card now. */
const ringed = (s: CardSlot, k: number): Rect => {
    const r = cardRect(s), half = (RING * k) / 2;
    return { x: r.x - half, y: r.y - half, width: r.width + 2 * half, height: r.height + 2 * half };
};
/** The widest a lane's name is drawn: every letter as wide as its font is high (wider than any letter of the font). */
const widestName = (font: number) => Math.max(...Object.values(LANE_NAMES).map((n) => n.length)) * font;

describe('the two lanes styles', () => {
    it('are the rows and the grid, and nothing else is one', () => {
        expect(LANES_STYLES).toEqual(['lanes', 'lanesGrid']);
        for (const s of LANES_STYLES) expect(isLanesStyle(s)).toBe(true);
        for (const s of ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical', 'Lanes', '', undefined, null, 3]) expect(isLanesStyle(s)).toBe(false);
    });
});

describe.each(LANES_STYLES)('%s', (style: LanesStyle) => {
    it.each(SIZES)('at %i x %i: the three lanes fill the frame without overlapping, in the order Rhythm, Notation, Pitch', (w, h) => {
        const g = lanesGeometry(style, w, h);
        const frame = { x: 0, y: 0, width: w, height: h };
        expect(g.k).toBeCloseTo(h / 360, 9);
        expect(g.areas.map((a) => a.lane)).toEqual(['rhythm', 'notation', 'pitch']);
        const all = [...g.areas.map((a) => a.rect), ...(g.about ? [g.about] : [])];
        for (const r of all) expect(inside(r, frame)).toBe(true);
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i], all[j])).toBe(false);
        // Together they are the whole frame.
        expect(all.reduce((sum, r) => sum + r.width * r.height, 0)).toBeCloseTo(w * h, 6);
        // The notation lane has the stave, the others cards.
        for (const a of g.areas) expect([!!a.stave, !!a.cards]).toEqual(a.lane === 'notation' ? [true, false] : [false, true]);
    });

    it.each(SIZES)('at %i x %i: every card, ringed, is inside its lane, and no card is over another', (w, h) => {
        const g = lanesGeometry(style, w, h);
        for (const a of g.areas) {
            if (!a.cards) continue;
            expect(a.cards.map((s) => s.offset)).toEqual(style === 'lanes' ? [-1, 0, 1, 2] : [-1, 0, 1]);
            for (const s of a.cards) expect(inside(ringed(s, g.k), a.rect)).toBe(true);
            for (let i = 0; i < a.cards.length; i++) {
                for (let j = i + 1; j < a.cards.length; j++) expect(overlap(ringed(a.cards[i], g.k), ringed(a.cards[j], g.k))).toBe(false);
            }
        }
    });

    it.each(SIZES)("at %i x %i: a lane's label is over none of its cards and inside its lane", (w, h) => {
        const g = lanesGeometry(style, w, h);
        for (const a of g.areas) {
            const l = a.label;
            const r = { x: l.x, y: l.cy - l.height / 2, width: labelWidth(l, widestName(l.font)), height: l.height };
            expect(inside(r, a.rect)).toBe(true);
            for (const s of a.cards ?? []) expect(overlap(r, ringed(s, g.k))).toBe(false);
            // Its picture and its name are inside it, in that order.
            const p = labelParts(l);
            expect(p.iconX).toBeGreaterThan(l.x);
            expect(p.textX).toBeGreaterThan(p.iconX + l.icon);
            expect(p.textX + widestName(l.font)).toBeLessThan(r.x + r.width);
        }
    });

    it.each(SIZES)('at %i x %i: the stave is inside its lane', (w, h) => {
        const g = lanesGeometry(style, w, h);
        const a = g.areas.find((x) => x.lane === 'notation')!;
        const st = a.stave!;
        expect(st.cy - st.height / 2).toBeGreaterThanOrEqual(a.rect.y);
        expect(st.cy + st.height / 2).toBeLessThanOrEqual(a.rect.y + a.rect.height);
        expect(st.fit).toBe(style === 'lanes' ? 'slide' : 'whole');
        if (style === 'lanesGrid') {
            expect(st.cx - st.maxWidth / 2).toBeGreaterThanOrEqual(a.rect.x);
            expect(st.cx + st.maxWidth / 2).toBeLessThanOrEqual(a.rect.x + a.rect.width);
            // Below the label.
            expect(st.cy - st.height / 2).toBeGreaterThan(a.label.cy + a.label.height / 2);
        }
    });

    it('is drawn the same at every size, only larger', () => {
        const [g1, g2, g3] = SIZES.map(([w, h]) => lanesGeometry(style, w, h));
        // Every length divided by how much larger the frame is; which card a slot is, and how opaque, are not lengths.
        const scaled = (g: ReturnType<typeof lanesGeometry>, by: number): unknown => JSON.parse(JSON.stringify(g), (key, v) =>
            typeof v === 'number' && key !== 'offset' && key !== 'opacity' ? v / by : v);
        const close = (x: unknown, y: unknown): boolean => typeof x === 'number' ? typeof y === 'number' && Math.abs(x - y) < 1e-9
            : Array.isArray(x) ? Array.isArray(y) && x.length === y.length && x.every((v, i) => close(v, y[i]))
            : typeof x === 'object' && x !== null ? typeof y === 'object' && y !== null && Object.keys(x).length === Object.keys(y).length
                && Object.entries(x).every(([key, v]) => close(v, (y as Record<string, unknown>)[key]))
            : x === y;
        expect(close(scaled(g2, 2), JSON.parse(JSON.stringify(g1)))).toBe(true);
        expect(close(scaled(g3, 3), JSON.parse(JSON.stringify(g1)))).toBe(true);
        // And not the same as a frame of another shape.
        expect(close(scaled(lanesGeometry(style, 1280, 640), 640 / 360), JSON.parse(JSON.stringify(g1)))).toBe(false);
    });
});

describe('the rows', () => {
    it.each(SIZES)("at %i x %i: every lane's now is in one column, a little right of the middle", (w, h) => {
        const g = lanesGeometry('lanes', w, h);
        const columns = g.areas.map((a) => a.stave ? a.stave.cx : a.cards!.find((s) => s.offset === 0)!.cx);
        for (const c of columns) expect(c).toBeCloseTo(w * NOW_COLUMN, 9);
    });

    it.each(SIZES)('at %i x %i: three bands one under another, a dashed line between each', (w, h) => {
        const g = lanesGeometry('lanes', w, h);
        g.areas.forEach((a, i) => expect(a.rect).toEqual({ x: 0, y: (h / 3) * i, width: w, height: h / 3 }));
        expect(g.dividers).toEqual([{ x0: 0, y0: h / 3, x1: w, y1: h / 3 }, { x0: 0, y0: (2 * h) / 3, x1: w, y1: (2 * h) / 3 }]);
        expect(g.about).toBeUndefined();
    });

    it.each(SIZES)("at %i x %i: the cards are as large as the band lets them be, the rhythm lane's raised to leave room for a tie", (w, h) => {
        const g = lanesGeometry('lanes', w, h);
        const k = h / 360, band = h / 3;
        const [rhythm, , pitch] = g.areas;
        const nowOf = (a: typeof rhythm) => a.cards!.find((s) => s.offset === 0)!;
        // The card now and its ring fill all but 6% of the band above and below.
        const tall = ringed(nowOf(pitch), k);
        expect(tall.height).toBeCloseTo(band * 0.88, 6);
        expect(nowOf(pitch).cy).toBeCloseTo(pitch.rect.y + band / 2, 9);
        expect(nowOf(rhythm).cy).toBeCloseTo(rhythm.rect.y + band / 2 - TIE_ROOM * k, 9);
        // Room under the rhythm lane's cards for a tie.
        expect(rhythm.rect.y + band - (ringed(nowOf(rhythm), k).y + tall.height)).toBeGreaterThanOrEqual(9 * k);
        // The labels are in the middle of their bands, at the left.
        g.areas.forEach((a) => { expect(a.label.cy).toBeCloseTo(a.rect.y + band / 2, 9); expect(a.label.x).toBeCloseTo(12 * k, 9); });
        expect(g.areas[1].stave!.height).toBeCloseTo(band * 0.8, 9);
    });
});

describe('the grid', () => {
    it.each(SIZES)('at %i x %i: Rhythm and Notation above, Pitch and the square that names the tune below', (w, h) => {
        const g = lanesGeometry('lanesGrid', w, h);
        const [rhythm, notation, pitch] = g.areas.map((a) => a.rect);
        expect(rhythm).toEqual({ x: 0, y: 0, width: w / 2, height: h / 2 });
        expect(notation).toEqual({ x: w / 2, y: 0, width: w / 2, height: h / 2 });
        expect(pitch).toEqual({ x: 0, y: h / 2, width: w / 2, height: h / 2 });
        expect(g.about).toEqual({ x: w / 2, y: h / 2, width: w / 2, height: h / 2 });
        expect(g.dividers).toEqual([{ x0: w / 2, y0: 0, x1: w / 2, y1: h }, { x0: 0, y0: h / 2, x1: w, y1: h / 2 }]);
    });

    it.each(SIZES)("at %i x %i: each lane's now is in the middle of its square, under its label", (w, h) => {
        const g = lanesGeometry('lanesGrid', w, h);
        for (const a of g.areas) {
            const cx = a.stave ? a.stave.cx : a.cards!.find((s) => s.offset === 0)!.cx;
            expect(cx).toBeCloseTo(a.rect.x + a.rect.width / 2, 9);
            for (const s of a.cards ?? []) expect(cardRect(s).y).toBeGreaterThan(a.label.cy + a.label.height / 2);
        }
    });
});

describe('cardSlots', () => {
    const unit = 0.5;
    const half = (scale: number, pad: number) => (CARDS.base * scale * unit) / 2 + pad * unit;
    const nowHalf = half(CARDS.now.scale, CARDS.now.pad);

    it('puts the card before, the card now and the cards after edge to edge, each a gap apart', () => {
        const s = cardSlots(500, 100, unit, 3, 0, 2000);
        expect(s.map((c) => c.offset)).toEqual([-1, 0, 1, 2, 3]);
        for (let i = 1; i < s.length; i++) expect(cardRect(s[i]).x - (cardRect(s[i - 1]).x + cardRect(s[i - 1]).width)).toBeCloseTo(CARDS.gap * unit, 9);
        expect(s[1]).toEqual({ offset: 0, cx: 500, cy: 100, side: CARDS.base * CARDS.now.scale * unit, pad: CARDS.now.pad * unit, corner: CARDS.corner * unit, opacity: 1 });
        expect(s[0].side).toBeCloseTo(CARDS.base * CARDS.before.scale * unit, 9);
        expect(s[0].opacity).toBe(CARDS.before.opacity);
        // Each card after is smaller and fainter than the one before it.
        expect(s.slice(2).map((c) => c.side / (CARDS.base * unit))).toEqual([0.7, 0.7 * 0.9, 0.7 * 0.81].map((v) => expect.closeTo(v, 9)));
        expect(s.slice(2).map((c) => c.opacity)).toEqual([0.7, 0.7 * 0.8, 0.7 * 0.64].map((v) => expect.closeTo(v, 9)));
        for (const c of s) expect(c.cy).toBe(100);
    });

    it('leaves out the card before when it would not fit whole, and each card after that would not', () => {
        const before = 500 - nowHalf - CARDS.gap * unit - 2 * half(CARDS.before.scale, CARDS.before.pad);
        expect(cardSlots(500, 0, unit, 1, before, 2000).map((c) => c.offset)).toEqual([-1, 0, 1]);
        expect(cardSlots(500, 0, unit, 1, before + 0.01, 2000).map((c) => c.offset)).toEqual([0, 1]);
        const firstEnd = 500 + nowHalf + CARDS.gap * unit + 2 * half(CARDS.after.scale, CARDS.after.pad);
        expect(cardSlots(500, 0, unit, 2, 0, firstEnd).map((c) => c.offset)).toEqual([-1, 0, 1]);
        expect(cardSlots(500, 0, unit, 2, 0, firstEnd - 0.01).map((c) => c.offset)).toEqual([-1, 0]);
        expect(cardSlots(500, 0, unit, 0, 0, 2000).map((c) => c.offset)).toEqual([-1, 0]);
    });
});
