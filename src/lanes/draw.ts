// Drawing a lanes frame: one tune shown three ways at once, every card in the column of its own beat (src/lanes/layout.ts
// says where everything goes; src/teach/lanes.ts says which card each beat is).
//
//   Rhythm    the syllable cards said, each over its note: a held card's length a soft bar along its beats, as the stave
//             shows a held note, and a tie under two cards that are one note held over a bar line
//   Notation  the tune's stave, drawn as Notation draws it at the lanes' spacing, its beat's box lit as the sheet lights it
//   Pitch     a bell a note, under its note, its length on it in the corner and as a soft bar along its beats
//
// A page of whole bars is shown. The beat now is lit in its column in every lane, as its box on the stave is; the card
// sounding is ringed, those already sung are faded, and those to come are clear. The page turns at a bar line. A card
// held over the end of a line is drawn again at the start of the next, tied, as a note is written again over a line's end.
//
// The lanes' labels and the ring are the app's dark ink, not the canon's voice colours, which would read as bell colours.
// A stage of the scaffold hides a beat's box and the card in that beat's column, with the sheet's own masks.
//
// Draws on the context it is given; the pictures and the colours of the masks come from the caller.

import { STAVE_PAGE, boxLeft, keyOfTune, type StaveTune } from '../notation/stave-board';
import { HOLD, paintLitBox, paintScene, staveScene, type Scene } from '../notation/stave-page';
import { drawContentMask, type ResolvedMaskMode } from '../scaffold';
import { REST_CARD, type LaneItem, type Lanes } from '../teach/lanes';
import { drawNoteBadge } from '../teach/note-badge';
import {
    CARD, LANE_NAMES, LIT_PAD, PAST_OPACITY, RING, STAVE_REACH, barLinesIn, boxRectOf, cardRectOf, columnOf, labelWidth, lanesGeometry, lineSpan, pageOf,
    type Label, type LaneArea, type LaneName, type LanesGeometry, type LanesStyle, type Rect,
} from './layout';

export const INK = '#1b1740';
export const FONT = 'Andika, sans-serif';

/** Each lane's colour, mixed a little into the video's background for its lane (the about square is See Song's gold). */
export const LANE_HUES: Readonly<Record<LaneName | 'about', string>> = { rhythm: '#37af69', notation: '#8769d7', pitch: '#2d73b9', about: '#ebb905' };
export const WASH = 0.1;

const S = STAVE_PAGE.space;

export interface Picture {
    readonly image: CanvasImageSource;
    readonly width: number;
    readonly height: number;
}

/** A stage of the scaffold: which beats it hides, and how, as the sheet hides them. */
export interface LanesStage {
    readonly hidden: (beat: number) => boolean;
    readonly mode: (beat: number) => ResolvedMaskMode;
    readonly wordBand: number;
    /** The colour a beat's box is covered with (its picture's own background). */
    readonly boxColour: (beat: number) => string;
    /** The colour a card is covered with. */
    readonly cardColour: (card: string) => string;
    /**
     * A clear layer at least `width` by `height` to put a hidden card's picture and mask together on, so that faded as one
     * the mask hides all it covers, as See Song's conveyor puts a masked tile together (drawn straight onto the frame at
     * the card's fade, the picture would show through its mask). Without one, the card is drawn straight onto the frame.
     */
    readonly layer: (width: number, height: number) => CanvasRenderingContext2D | null;
}

export interface LanesFrame {
    readonly style: LanesStyle;
    /** The tune as written on the stave, and its cards. */
    readonly tune: StaveTune;
    readonly lanes: Lanes;
    /** The beat sounding (its box lit), or -1 before the first. */
    readonly beat: number;
    readonly background: string;
    /** A card's picture, or undefined while it loads (its white card is drawn empty). */
    readonly card: (id: string) => Picture | undefined;
    /** The picture of a section, for its lane's label. */
    readonly icon: (lane: LaneName) => Picture | undefined;
    readonly stage?: LanesStage;
    /** The grid's fourth square: the tune's title, its time and its key. */
    readonly about: { readonly title: string; readonly time: string; readonly key: string };
}

/** A colour as red, green and blue, from #rgb or #rrggbb; white for anything else. */
function rgbOf(colour: string): [number, number, number] {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour.trim());
    if (!m) return [255, 255, 255];
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** The background with `amount` of a lane's colour mixed in. */
export function washOf(background: string, hue: string, amount = WASH): string {
    const b = rgbOf(background), c = rgbOf(hue);
    const mix = b.map((v, i) => Math.round(v * (1 - amount) + c[i] * amount));
    return `rgb(${mix[0]}, ${mix[1]}, ${mix[2]})`;
}

/** The page a frame shows: the first before the first beat, the last after the music ends. */
export const shownPage = (g: LanesGeometry, beat: number, beats: number): number => pageOf(g.layout, Math.min(Math.max(beat, 0), Math.max(beats - 1, 0)));

/** Draw a lanes frame `w` by `h` pixels. */
export function drawLanes(ctx: CanvasRenderingContext2D, w: number, h: number, f: LanesFrame): void {
    const g = lanesGeometry(f.style, w, h, f.tune.time, keyOfTune(f.tune));
    const k = g.k;
    const page = shownPage(g, f.beat, f.lanes.beats);
    ctx.save();
    ctx.fillStyle = f.background;
    ctx.fillRect(0, 0, w, h);
    for (const area of g.areas) {
        ctx.save();
        clipTo(ctx, area.rect);
        ctx.fillStyle = washOf(f.background, LANE_HUES[area.lane]);
        ctx.fillRect(area.rect.x, area.rect.y, area.rect.width, area.rect.height);
        if (area.lane === 'notation') drawStave(ctx, g, area, f, page);
        else drawCards(ctx, g, area, area.lane === 'rhythm' ? f.lanes.rhythm : f.lanes.bells, f, page);
        drawLabel(ctx, area.label, LANE_NAMES[area.lane], f.icon(area.lane), k);
        ctx.restore();
    }
    if (g.about) drawAbout(ctx, g.about, f, k);
    for (const d of g.dividers) divider(ctx, d.x0, d.y0, d.x1, d.y1, k);
    ctx.restore();
}

function clipTo(ctx: CanvasRenderingContext2D, r: Rect) {
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.width, r.height);
    ctx.clip();
}

// ---- What a page shows of a lane ----

/**
 * A card as a page shows it: the part of an item on one line of the page, from its first beat there for `beats` beats.
 * `head` is the item's own first beat; a card that is not is the item held over from the line before, drawn again.
 */
export interface Placed {
    readonly item: LaneItem;
    readonly index: number;
    readonly line: number;
    readonly from: number;
    readonly beats: number;
    readonly head: boolean;
    /** Tied in from the line before (or the page before), and out to the next. */
    readonly tieIn: boolean;
    readonly tieOut: boolean;
}

/** The cards of `items` that page `page` shows, split at the ends of its lines, in order. */
export function placedOn(items: readonly LaneItem[], perLine: number, perPage: number, page: number): Placed[] {
    const first = page * perPage, end = first + perPage;
    const out: Placed[] = [];
    items.forEach((item, index) => {
        const itemEnd = item.at + item.beats;
        for (let from = Math.max(item.at, first); from < Math.min(itemEnd, end);) {
            const lineEnd = (Math.floor(from / perLine) + 1) * perLine;
            const to = Math.min(itemEnd, lineEnd);
            const head = from === item.at;
            const next = items[index + 1];
            out.push({
                item, index, line: Math.floor((from - first) / perLine), from, beats: to - from, head,
                // Held over from the line before; or tied to the card before, which ended at the end of that line.
                tieIn: !head || (item.tied && item.at % perLine === 0),
                // Held on past this line's end; or the next card is tied to this one and starts the next line.
                tieOut: to < itemEnd || (to === itemEnd && to % perLine === 0 && next?.tied === true && next.at === itemEnd),
            });
            from = to;
        }
    });
    return out;
}

/** Whether a card has been sung (faded), is sounding (ringed) or is to come, at `beat` (-1 before the first: all to come). */
const stateOf = (p: Placed, beat: number): 'past' | 'now' | 'next' =>
    beat < 0 ? 'next' : p.from + p.beats <= beat ? 'past' : p.from <= beat ? 'now' : 'next';

// ---- Cards ----

/** A lane of cards: the lit column, the bar lines, each card with its length, and the ties between cards. */
function drawCards(ctx: CanvasRenderingContext2D, g: LanesGeometry, area: LaneArea, items: readonly LaneItem[], f: LanesFrame, page: number) {
    if (!area.cards || items.length === 0) return;
    const k = g.k;
    const { perLine, perPage } = g.layout;
    const placed = placedOn(items, perLine, perPage, page);
    // The beat now is lit in its column, as its box on the stave is, before the cards are drawn over it.
    const beat = f.beat >= 0 ? Math.min(f.beat, f.lanes.beats - 1) : -1;
    if (beat >= 0 && pageOf(g.layout, beat) === page) {
        const r = cardRectOf(g, area, beat), c = columnOf(g, area, beat);
        const pad = LIT_PAD * k;
        const lit: Rect = { x: c.x, y: r.y - pad, width: c.width, height: r.height + 2 * pad };
        // As the stave's lit box is drawn, at the stave's size and on white as the stave's paper is, so the two read as one
        // (multiplied straight onto the lane's colour, its yellow would darken).
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(lit.x, lit.y, lit.width, lit.height, STAVE_PAGE.box.radius * S * g.scale);
        ctx.fill();
        ctx.restore();
        paintLitBox(ctx, lit, f.tune.colours, g.scale);
    }
    drawBarLines(ctx, g, area, page, f.lanes.beats);
    const shown = new Map<number, { p: Placed; rect: Rect; opacity: number }>();
    for (const p of placed) {
        const state = stateOf(p, beat);
        const opacity = state === 'past' ? PAST_OPACITY : 1;
        const rect = cardRectOf(g, area, p.from);
        if (p.beats > 1) drawHold(ctx, g, area, p, rect, opacity);
        drawCard(ctx, rect, p, f, state === 'now', opacity, area.lane === 'pitch', k);
        shown.set(p.from, { p, rect, opacity });
    }
    // A tie under a card that goes on sounding the note before it: whole where both are on one line, and in two halves
    // over a line's end, as the stave draws a tie.
    const span = lineSpan(g, area);
    for (const { p, rect, opacity } of shown.values()) {
        const before = p.head && p.item.tied ? [...shown.values()].find((s) => s.p.index === p.index - 1 && s.p.line === p.line) : undefined;
        if (before) tie(ctx, before.rect, rect, opacity, k);
        else if (p.tieIn) tie(ctx, null, rect, opacity, k, span.from);
        if (p.tieOut) tie(ctx, rect, null, opacity, k, span.to);
    }
}

/** The bar lines between the bars of each line of cards, faint, so the lanes' bars are the stave's. */
function drawBarLines(ctx: CanvasRenderingContext2D, g: LanesGeometry, area: LaneArea, page: number, beats: number) {
    if (!area.cards) return;
    const k = g.k, half = area.cards.side / 2 + (LIT_PAD + RING) * k;
    const { perLine, perPage, time } = g.layout;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.5 * k;
    area.cards.rows.forEach((cy, line) => {
        const first = page * perPage + line * perLine;
        barLinesIn(g, area).forEach((x, i) => {
            // Only between bars the tune reaches.
            if (first + (i + 1) * time >= beats) return;
            ctx.beginPath();
            ctx.moveTo(x, cy - half);
            ctx.lineTo(x, cy + half);
            ctx.stroke();
        });
    });
    ctx.restore();
}

/** A held card's length: a soft bar from the card along the beats it is held through, as the stave draws a held note's. */
function drawHold(ctx: CanvasRenderingContext2D, g: LanesGeometry, area: LaneArea, p: Placed, card: Rect, opacity: number) {
    const k = g.k;
    const last = columnOf(g, area, p.from + p.beats - 1);
    const height = 9 * k;
    const x0 = card.x + card.width + 3 * k, x1 = last.x + last.width - 6 * k;
    if (x1 <= x0) return;
    ctx.save();
    ctx.globalAlpha = opacity * HOLD.alpha * 1.6;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(x0, card.y + card.height / 2 - height / 2, x1 - x0, height, height / 2);
    ctx.fill();
    ctx.restore();
}

function drawCard(ctx: CanvasRenderingContext2D, r: Rect, p: Placed, f: LanesFrame, now: boolean, opacity: number, badge: boolean, k: number) {
    const item = p.item;
    const corner = CARD.corner * k;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = '#ffffff';
    if (now) {
        ctx.shadowColor = 'rgba(27, 23, 64, 0.25)';
        ctx.shadowBlur = 10 * k;
        ctx.shadowOffsetY = 2 * k;
    }
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.width, r.height, corner);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    if (now) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = RING * k;
        ctx.stroke();
    }
    // The picture inside the card's white edge.
    const inset = r.width * 0.06;
    const side = r.width - 2 * inset;
    const x = r.x + inset, y = r.y + inset;
    const pic = f.card(item.card);
    // A hidden card's picture, length and mask go on a layer of their own first, placed on whole pixels so the picture
    // is drawn as it would be on the frame; the layer is then laid on the frame at the card's fade.
    const stage = f.stage?.hidden(p.from) ? f.stage : undefined;
    const lx = Math.floor(x), ly = Math.floor(y);
    const lw = Math.ceil(x - lx + side), lh = Math.ceil(y - ly + side);
    const layer = stage?.layer(lw, lh) ?? null;
    const on = layer ?? ctx;
    const ox = layer ? x - lx : x, oy = layer ? y - ly : y;
    if (layer) {
        layer.save();
        layer.setTransform(1, 0, 0, 1, 0, 0);
        layer.globalAlpha = 1;
        layer.globalCompositeOperation = 'source-over';
        layer.clearRect(0, 0, lw, lh);
    }
    if (pic && pic.width > 0 && pic.height > 0) {
        const fit = Math.min(side / pic.width, side / pic.height);
        const dw = pic.width * fit, dh = pic.height * fit;
        on.imageSmoothingEnabled = true;
        on.imageSmoothingQuality = 'high';
        on.drawImage(pic.image, ox + (side - dw) / 2, oy + (side - dh) / 2, dw, dh);
    }
    // A bell says how long it is held on this line, as Create's video draws it; a rest's card is the Shh, which has no
    // length to show.
    if (badge && item.card !== REST_CARD) drawNoteBadge(on, p.beats, ox + side * 0.115, oy + side * 0.115, side * 0.2, side * 0.2);
    if (stage) drawContentMask(on, stage.cardColour(item.card), ox, oy, side, side, stage.mode(p.from), stage.wordBand, k);
    if (layer) {
        ctx.drawImage(layer.canvas, 0, 0, lw, lh, lx, ly, lw, lh);
        layer.restore();
    }
    ctx.restore();
}

/**
 * A tie, as a slur under two cards, thick in the middle: from under the first card's middle to under the second's. With
 * no first card it comes in from `edge` (the line's start), and with no second it goes out to `edge` (the line's end).
 */
function tie(ctx: CanvasRenderingContext2D, a: Rect | null, b: Rect | null, opacity: number, k: number, edge = 0) {
    const ref = (a ?? b)!;
    const y = ref.y + ref.height + 2 * k;
    const x0 = a ? a.x + a.width * 0.62 : edge - 4 * k;
    const x1 = b ? b.x + b.width * 0.38 : edge + 4 * k;
    if (x1 <= x0) return;
    const depth = Math.min(9 * k, 0.12 * (x1 - x0) + 4 * k);
    const mid = (x0 + x1) / 2;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = INK;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo(mid, y + depth, x1, y);
    ctx.quadraticCurveTo(mid, y + depth - 4 * k, x0, y);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
}

// ---- The stave ----

/**
 * What page `page` of the lanes shows of the tune's stave: its lines as Notation draws them at the lanes' spacing, up to
 * the end of the tune's last bar (a line after it is not drawn, and the last line stops at the bar's end).
 */
export function laneScene(tune: StaveTune, g: LanesGeometry, page: number, beats: number): Scene {
    const layout = g.layout;
    const scene = staveScene(tune, page, {}, layout);
    const first = page * layout.perPage;
    const staves = scene.staves.flatMap((st) => {
        const start = first + st.line * layout.perLine;
        if (start >= beats) return [];
        const left = beats - start;
        if (left >= layout.perLine) return [st];
        const right = boxLeft(layout, left - 1) + layout.boxWidth + STAVE_PAGE.endPad * S;
        // The bar lines between the bars it keeps (the i-th is before bar i + 1); the line's own end closes the last.
        return [{ ...st, right, bars: st.bars.filter((_, i) => (i + 1) * layout.time < left) }];
    });
    return { ...scene, staves, boxes: scene.boxes.filter((b) => b.index < beats) };
}

/** The stave: the page's lines on white paper, the boxes a stage hides covered, and the beat now's box lit. */
function drawStave(ctx: CanvasRenderingContext2D, g: LanesGeometry, area: LaneArea, f: LanesFrame, page: number) {
    if (!area.paper) return;
    const k = g.k, sc = g.scale;
    const scene = laneScene(f.tune, g, page, f.lanes.beats);
    if (scene.staves.length === 0) return;
    // The paper as long and as deep as the lines drawn on it.
    const side = STAVE_PAGE.band.side * S;
    const right = Math.max(...scene.staves.map((st) => st.right));
    const lastTop = Math.max(...scene.staves.map((st) => st.top));
    const paper: Rect = {
        x: area.paper.x, y: area.paper.y,
        width: Math.min(area.paper.width, area.origin.x + (right + side) * sc - area.paper.x),
        height: Math.min(area.paper.height, area.origin.y + (lastTop + STAVE_REACH.below * S) * sc - area.paper.y),
    };
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(27, 23, 64, 0.18)';
    ctx.shadowBlur = 8 * k;
    ctx.beginPath();
    ctx.roundRect(paper.x, paper.y, paper.width, paper.height, 8 * k);
    ctx.fill();
    ctx.restore();
    ctx.save();
    clipTo(ctx, paper);
    ctx.translate(area.origin.x, area.origin.y);
    ctx.scale(sc, sc);
    paintScene(ctx, scene);
    ctx.restore();
    const first = page * g.layout.perPage;
    const last = Math.min(first + g.layout.perPage, f.lanes.beats);
    if (f.stage) {
        for (let b = first; b < last; b++) {
            if (!f.stage.hidden(b)) continue;
            const r = boxRectOf(g, area, b);
            drawContentMask(ctx, f.stage.boxColour(b), r.x, r.y, r.width, r.height, f.stage.mode(b), f.stage.wordBand, k);
        }
    }
    const beat = Math.min(f.beat, f.lanes.beats - 1);
    if (f.beat >= 0 && beat >= first && beat < last) paintLitBox(ctx, boxRectOf(g, area, beat), f.tune.colours, sc);
}

// ---- Labels, lines between, the about square ----

function drawLabel(ctx: CanvasRenderingContext2D, l: Label, name: string, icon: Picture | undefined, k: number) {
    ctx.save();
    // The name at its font, smaller where it would not fit the room the label has.
    let font = l.font;
    ctx.font = `700 ${font}px ${FONT}`;
    const wide = ctx.measureText(name).width;
    if (wide > l.text.width) {
        font *= l.text.width / wide;
        ctx.font = `700 ${font}px ${FONT}`;
    }
    // Measured from the line the letters stand on, for the name's height as well as its width.
    ctx.textBaseline = 'alphabetic';
    const metrics = ctx.measureText(name);
    const width = labelWidth(l, metrics.width, k);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(l.rect.x, l.rect.y, width, l.rect.height, l.rect.height / 2);
    ctx.fill();
    const r = l.icon.size / 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(l.icon.cx, l.icon.cy, r, 0, Math.PI * 2);
    ctx.fill();
    if (icon && icon.width > 0 && icon.height > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(l.icon.cx, l.icon.cy, r - k, 0, Math.PI * 2);
        ctx.clip();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(icon.image, l.icon.cx - r + k, l.icon.cy - r + k, 2 * r - 2 * k, 2 * r - 2 * k);
        ctx.restore();
    }
    // The name's letters, from the top of the tallest to the line they stand on, centred on the pill's middle; a tail below
    // the line, as Rhythm's y, hangs as in print. Measured in the font drawn, so it holds at every size.
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(name, l.text.x, l.text.y + metrics.actualBoundingBoxAscent / 2);
    ctx.restore();
}

function divider(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, k: number) {
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 120, 140, 0.55)';
    ctx.lineWidth = 2 * k;
    ctx.setLineDash([8 * k, 6 * k]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
}

/** The grid's fourth square, until the words have a lane: the tune's title, and its time and key. */
function drawAbout(ctx: CanvasRenderingContext2D, r: Rect, f: LanesFrame, k: number) {
    ctx.save();
    clipTo(ctx, r);
    ctx.fillStyle = washOf(f.background, LANE_HUES.about);
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = r.x + r.width / 2, room = r.width - 32 * k;
    ctx.font = `700 ${22 * k}px ${FONT}`;
    const lines = wrap(ctx, f.about.title.trim() || 'My tune', room, 2);
    const lh = 27 * k;
    const titleTop = r.y + r.height / 2 - 10 * k - ((lines.length - 1) * lh) / 2;
    lines.forEach((t, i) => ctx.fillText(t, cx, titleTop + i * lh));
    ctx.font = `400 ${16 * k}px ${FONT}`;
    ctx.fillText(`${f.about.time}  ·  ${f.about.key}`, cx, titleTop + (lines.length - 1) * lh + 32 * k);
    ctx.restore();
}

/**
 * Words as up to `most` lines no wider than `width`, the last cut short with an ellipsis where they do not all fit: after
 * a whole word where it can be, so no word is shown half; a word wider than a line on its own is cut between its letters.
 */
export function wrap(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, width: number, most: number): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const word of words) {
        const next = cur ? `${cur} ${word}` : word;
        if (ctx.measureText(next).width <= width || !cur) cur = next;
        else { lines.push(cur); cur = word; }
    }
    if (cur) lines.push(cur);
    if (lines.length > most) lines.splice(most - 1, lines.length - most + 1, lines.slice(most - 1).join(' '));
    const fits = (t: string) => ctx.measureText(`${t}…`).width <= width;
    return lines.map((l) => {
        if (ctx.measureText(l).width <= width) return l;
        const kept = l.split(' ');
        while (kept.length > 1 && !fits(kept.join(' '))) kept.pop();
        let cut = kept.join(' ');
        while (cut.length > 1 && !fits(cut)) cut = cut.slice(0, -1);
        return `${cut.trimEnd()}…`;
    });
}

