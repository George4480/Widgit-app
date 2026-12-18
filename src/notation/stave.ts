// The stave cards: a note on a five-line stave with a treble clef, drawn by the app (no picture file is its source),
// from middle C on a ledger line below the stave up to the C in the third space. A note on the stave is a fixed pitch,
// so it is named by its pitch (C, D, E …): solfa is movable (do is wherever the key puts it), so a stave note has no
// solfa name of its own. A card writes its pitch beneath, or shows the note alone. Its note is always black: a bell's
// colour is a scale point (do is scale point 1, wherever the key puts it), not a pitch.
//
// In the code, too, each note is filed by its pitch, c4 (middle C) to c5 (the C above), and sounds at that pitch (MIDI);
// no stave note is filed under a solfa name, because solfa belongs to a key and the stave here has none.
//
// Pitch cards (drawPitchCard) answer a note on the stave: one pitch on a card of its own.
//
// The same drawing makes the cards the Notation board maker uses (src/teach/cards/staff-*.jpg, made by
// docs/brand/make-stave-cards.mjs) and the cards the activities draw as they go (src/exercises/pictures.ts).
//
// The clef is drawn here: a smooth line through a few points, thicker and thinner along its length as a pen would make
// it. Everything else is lines, an oval and a word.

/** The notes a stave card shows. */
export const STAVE_NOTES = ['c4', 'd4', 'e4', 'f4', 'g4', 'a4', 'b4', 'c5'] as const;
export type StaveNote = (typeof STAVE_NOTES)[number];

/** Where each note sits, in half-spaces up from the bottom line (E above middle C): middle C on the first ledger line below. */
export const STAFF_STEP: Readonly<Record<StaveNote, number>> = { c4: -2, d4: -1, e4: 0, f4: 1, g4: 2, a4: 3, b4: 4, c5: 5 };

/** The pitch of each note, as it is written: middle C to the C above. */
export const PITCH: Readonly<Record<StaveNote, string>> = { c4: 'C', d4: 'D', e4: 'E', f4: 'F', g4: 'G', a4: 'A', b4: 'B', c5: 'C' };
/** What each note is called, the C above middle C told from middle C. */
export const PITCH_NAME: Readonly<Record<StaveNote, string>> = { c4: 'C', d4: 'D', e4: 'E', f4: 'F', g4: 'G', a4: 'A', b4: 'B', c5: 'High C' };
/** The pitch each note sounds at, as a MIDI note number (60 is middle C). */
export const MIDI: Readonly<Record<StaveNote, number>> = { c4: 60, d4: 62, e4: 64, f4: 65, g4: 67, a4: 69, b4: 71, c5: 72 };
/** Whether an id is one of the stave's notes. */
export const isStaveNote = (id: string): id is StaveNote => Object.hasOwn(STAFF_STEP, id);

export const INK = '#1d1a2c';
export const PANEL = '#ffffff';
/** The plate round the card: a soft sky blue, so a stave card is told from a bell (peach) or a rhythm card (lavender). */
export const PLATE = '#cfe6ff';
/** A pitch card's plate: a soft mint, told from a stave card. */
export const PITCH_PLATE = '#d3f0e1';

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function luminance(c: string): number {
    const [r, g, b] = hex(c).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** The contrast of two colours, as WCAG measures it (1 to 21). */
export function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** The clef's centre line, in stave spaces (the top line at y 0, the bottom line at y 4, the G line at y 3), and the pen's width at each point. */
const CLEF_POINTS: readonly (readonly [number, number])[] = [
    [1.30, 3.05], [0.92, 2.78], [0.98, 2.30], [1.45, 2.08], [2.02, 2.35], [2.22, 3.00], [1.92, 3.72],
    [1.25, 4.10], [0.55, 3.95], [0.14, 3.35], [0.12, 2.55], [0.60, 1.78], [1.22, 1.22], [1.72, 0.55],
    [2.00, -0.25], [1.92, -1.05], [1.62, -1.50], [1.32, -1.22], [1.16, -0.45], [1.18, 0.60], [1.28, 2.05],
    [1.42, 3.55], [1.50, 4.60], [1.45, 5.25], [1.12, 5.70], [0.72, 5.72], [0.52, 5.45],
];
const CLEF_WIDTHS: readonly number[] = [
    0.11, 0.14, 0.17, 0.17, 0.22, 0.29, 0.33,
    0.33, 0.35, 0.37, 0.32, 0.23, 0.18, 0.16,
    0.15, 0.13, 0.11, 0.11, 0.13, 0.15, 0.17,
    0.18, 0.18, 0.16, 0.15, 0.14, 0.13,
];
/** The ball at the end of the clef's tail. */
export const CLEF_BALL = { x: 0.72, y: 5.38, r: 0.31 } as const;

/**
 * The outline of a line drawn through `points` (a Catmull-Rom curve) whose width changes smoothly from point to point,
 * as an SVG path in the points' own units: one closed shape to fill.
 */
export function strokeOutline(points: readonly (readonly [number, number])[], widths: readonly number[], samples = 14): string {
    const n = points.length;
    const at = (i: number) => points[Math.max(0, Math.min(n - 1, i))];
    const width = (i: number) => widths[Math.max(0, Math.min(n - 1, i))];
    const line: [number, number, number][] = [];
    for (let i = 0; i < n - 1; i++) {
        const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        for (let k = 0; k < samples; k++) {
            const t = k / samples, t2 = t * t, t3 = t2 * t;
            const c = (j: 0 | 1) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
            const s = t * t * (3 - 2 * t);
            line.push([c(0), c(1), width(i) * (1 - s) + width(i + 1) * s]);
        }
    }
    line.push([points[n - 1][0], points[n - 1][1], widths[n - 1]]);
    const left: [number, number][] = [], right: [number, number][] = [];
    line.forEach(([x, y, w], i) => {
        const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
        left.push([x - dy * w / 2, y + dx * w / 2]);
        right.push([x + dy * w / 2, y - dx * w / 2]);
    });
    const ring = [...left, ...right.reverse()];
    return 'M' + ring.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join(' L') + ' Z';
}

/** The treble clef's outline, in stave spaces (see CLEF_POINTS). */
export const CLEF_PATH = strokeOutline(CLEF_POINTS, CLEF_WIDTHS);

/**
 * Where a card's parts are, on a card 1024 units square. The band above the stave, right of the clef, is left empty:
 * that is where the board maker draws how long a card is held (its "4 beats" label, or the note in the video).
 */
export const LAYOUT = {
    side: 1024,
    panel: { x: 92, y: 92, size: 840, radius: 44, edge: 13 },
    space: 72,
    top: 370,
    staffLeft: 150,
    staffRight: 874,
    line: 7,
    clefX: 168,
    noteX: 520,
    note: { rx: 0.68, ry: 0.5, tilt: -0.35 },
    ledgerHalf: 0.95,
    word: { y: 884, size: 112 },
} as const;

/** The height of a note's centre on the card, in card units. */
export const noteY = (note: StaveNote): number => LAYOUT.top + 4 * LAYOUT.space - STAFF_STEP[note] * LAYOUT.space / 2;

/** The ledger lines a note needs (their heights, in card units): one for middle C, none for the others here. */
export function ledgersOf(note: StaveNote): number[] {
    const out: number[] = [];
    for (let step = -2; step >= STAFF_STEP[note]; step -= 2) out.push(LAYOUT.top + 4 * LAYOUT.space - step * LAYOUT.space / 2);
    for (let step = 10; step <= STAFF_STEP[note]; step += 2) out.push(LAYOUT.top + 4 * LAYOUT.space - step * LAYOUT.space / 2);
    return out;
}

export interface StaveOptions {
    /** Write the note's pitch beneath the stave. */
    readonly words: boolean;
}

/** What 2D drawing needs: a canvas's context, or anything that draws the same way. Path2D comes from the page. */
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Draw a stave card filling a square of `size` at the context's origin: the plate, the white panel, the stave, the clef,
 * the note (with its ledger line) and, if asked, its pitch. The font must be loaded first (Andika, bold).
 */
export function drawStaveCard(ctx: Context, note: StaveNote, options: StaveOptions, size: number = LAYOUT.side): void {
    const L = LAYOUT, S = L.space;
    ctx.save();
    ctx.scale(size / L.side, size / L.side);
    cardFace(ctx, PLATE);

    ctx.strokeStyle = INK;
    ctx.lineWidth = L.line;
    ctx.lineCap = 'butt';
    for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(L.staffLeft, L.top + i * S);
        ctx.lineTo(L.staffRight, L.top + i * S);
        ctx.stroke();
    }

    ctx.save();
    ctx.translate(L.clefX, L.top);
    ctx.scale(S, S);
    ctx.fillStyle = INK;
    ctx.fill(new Path2D(CLEF_PATH));
    ctx.beginPath();
    ctx.arc(CLEF_BALL.x, CLEF_BALL.y, CLEF_BALL.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    for (const y of ledgersOf(note)) {
        ctx.beginPath();
        ctx.moveTo(L.noteX - L.ledgerHalf * S, y);
        ctx.lineTo(L.noteX + L.ledgerHalf * S, y);
        ctx.stroke();
    }

    const y = noteY(note);
    ctx.beginPath();
    ctx.ellipse(L.noteX, y, L.note.rx * S, L.note.ry * S, L.note.tilt, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();

    if (options.words) {
        ctx.font = `700 ${L.word.size}px Andika, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = INK;
        ctx.fillText(PITCH[note], L.side / 2, L.word.y);
    }
    ctx.restore();
}

/**
 * How a pupil's own note is drawn over the right stave card when a tune is answered wrongly: the same note head, with
 * its ledger line, in ink, see-through, with a firmer edge. The stave and the right note show through it, so the right
 * melody's shape and the pupil's can be compared. It is no bell's colour: a colour is a scale point.
 */
export const GHOST = { fill: 0.35, edge: 0.8, ledger: 0.5, width: 0.1 } as const;

/** Draw a pupil's note (see GHOST) over a stave card already drawn in a square of `size`. */
export function drawGhostNote(ctx: Context, note: StaveNote, size: number = LAYOUT.side): void {
    const L = LAYOUT, S = L.space;
    ctx.save();
    ctx.scale(size / L.side, size / L.side);
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineCap = 'butt';
    ctx.globalAlpha = GHOST.ledger;
    ctx.lineWidth = L.line;
    for (const y of ledgersOf(note)) {
        ctx.beginPath();
        ctx.moveTo(L.noteX - L.ledgerHalf * S, y);
        ctx.lineTo(L.noteX + L.ledgerHalf * S, y);
        ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(L.noteX, noteY(note), L.note.rx * S, L.note.ry * S, L.note.tilt, 0, Math.PI * 2);
    ctx.globalAlpha = GHOST.fill;
    ctx.fill();
    ctx.globalAlpha = GHOST.edge;
    ctx.lineWidth = GHOST.width * S;
    ctx.stroke();
    ctx.restore();
}

/** The plate and the white panel every card has. */
function cardFace(ctx: Context, plate: string): void {
    const L = LAYOUT;
    ctx.fillStyle = plate;
    ctx.fillRect(0, 0, L.side, L.side);
    ctx.beginPath();
    ctx.roundRect(L.panel.x, L.panel.y, L.panel.size, L.panel.size, L.panel.radius);
    ctx.fillStyle = PANEL;
    ctx.fill();
    ctx.lineWidth = L.panel.edge;
    ctx.strokeStyle = INK;
    ctx.stroke();
}

/**
 * Where a pitch card's writing goes, in card units. As on a stave card, the band at the top is left empty: that is where
 * the board maker draws how long a card is held (its "4 beats" label, or the note in the video), so the pitch and the
 * word "high" sit below it.
 */
export const PITCH_LAYOUT = { size: 480, y: 800, highY: 870, high: { size: 140, y: 480 } } as const;

/**
 * Draw a pitch card filling a square of `size`: the note's pitch, large, below the band kept for the length, and for
 * the C above middle C the word "high" over it. The font must be loaded first (Andika, bold).
 */
export function drawPitchCard(ctx: Context, note: StaveNote, size: number = LAYOUT.side): void {
    const L = LAYOUT;
    ctx.save();
    ctx.scale(size / L.side, size / L.side);
    cardFace(ctx, PITCH_PLATE);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const P = PITCH_LAYOUT;
    ctx.font = `700 ${P.size}px Andika, sans-serif`;
    ctx.fillText(PITCH[note], L.side / 2, note === 'c5' ? P.highY : P.y);
    if (note === 'c5') {
        ctx.font = `700 ${P.high.size}px Andika, sans-serif`;
        ctx.fillText('high', L.side / 2, P.high.y);
    }
    ctx.restore();
}
