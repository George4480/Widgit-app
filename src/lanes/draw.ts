// Drawing a lanes frame: one tune shown three ways at once, every lane on the same beat (src/lanes/layout.ts says where
// everything goes; src/teach/lanes.ts says which card each beat is).
//
//   Rhythm    the syllable cards said: the card now ringed, a tie under two cards that are one held note
//   Notation  the line of stave the tune was written on, its beat's box lit as the sheet lights it
//   Pitch     a bell a note, with its length as a note in the corner, as Create's video draws a held bell
//
// The lanes' labels and the ring are the app's dark ink, not the canon's voice colours, which would read as bell colours.
// A stage of the scaffold hides a beat's box and any card that starts on that beat, with the sheet's own masks.
//
// Draws on the context it is given; the pictures and the colours of the masks come from the caller.

import { paintLitBox } from '../notation/stave-page';
import { drawContentMask, type ResolvedMaskMode } from '../scaffold';
import { REST_CARD, itemAt, type LaneItem, type Lanes } from '../teach/lanes';
import { drawNoteBadge } from '../teach/note-badge';
import { LANE_NAMES, RING, cardRect, labelParts, labelWidth, lanesGeometry, type CardSlot, type Label, type LaneArea, type LaneName, type LanesStyle, type Rect, type StavePlace } from './layout';

export const INK = '#1b1740';
export const FONT = 'Andika, sans-serif';

/** Each lane's colour, mixed a little into the video's background for its lane (the about square is See Song's gold). */
export const LANE_HUES: Readonly<Record<LaneName | 'about', string>> = { rhythm: '#37af69', notation: '#8769d7', pitch: '#2d73b9', about: '#ebb905' };
export const WASH = 0.1;

export interface Picture {
    readonly image: CanvasImageSource;
    readonly width: number;
    readonly height: number;
}

/** The tune's stave, as the board's own pictures of its lines. */
export interface LanesStave {
    /** The line the box of `beat` is on (every page's lines in order, 0 first), and the box in that line's page pixels (the line's top-left 0, 0). */
    readonly boxOf: (beat: number) => { readonly line: number; readonly rect: Rect } | undefined;
    /** A line's size in page pixels, and its picture (none while it is missing). */
    readonly line: (line: number) => { readonly width: number; readonly height: number; readonly picture?: Picture } | undefined;
    /** Whether the notes are in their bells' colours: the lit box is then a frame, as the sheet's is. */
    readonly colours: boolean;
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
    readonly lanes: Lanes;
    /** The beat sounding (its box lit), or -1 before the first. */
    readonly beat: number;
    readonly background: string;
    /** A card's picture, or undefined while it loads (its white card is drawn empty). */
    readonly card: (id: string) => Picture | undefined;
    /** The picture of a section, for its lane's label. */
    readonly icon: (lane: LaneName) => Picture | undefined;
    readonly stave: LanesStave;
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

/** Draw a lanes frame `w` by `h` pixels. */
export function drawLanes(ctx: CanvasRenderingContext2D, w: number, h: number, f: LanesFrame): void {
    const g = lanesGeometry(f.style, w, h);
    const k = g.k;
    ctx.save();
    ctx.fillStyle = f.background;
    ctx.fillRect(0, 0, w, h);
    for (const area of g.areas) {
        ctx.save();
        clipTo(ctx, area.rect);
        ctx.fillStyle = washOf(f.background, LANE_HUES[area.lane]);
        ctx.fillRect(area.rect.x, area.rect.y, area.rect.width, area.rect.height);
        if (area.stave) drawStave(ctx, area.stave, area.rect, f, k);
        else if (area.cards) drawCards(ctx, area, itemsOf(f.lanes, area.lane), f, k);
        drawLabel(ctx, area.label, LANE_NAMES[area.lane], f.icon(area.lane), k);
        ctx.restore();
    }
    if (g.about) drawAbout(ctx, g.about, f, k);
    for (const d of g.dividers) divider(ctx, d.x0, d.y0, d.x1, d.y1, k);
    ctx.restore();
}

const itemsOf = (lanes: Lanes, lane: LaneName): readonly LaneItem[] => (lane === 'rhythm' ? lanes.rhythm : lanes.bells);

function clipTo(ctx: CanvasRenderingContext2D, r: Rect) {
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.width, r.height);
    ctx.clip();
}

// ---- Cards ----

/** The cards of a lane: the one before, now and the next, from the item sounding. Before the first beat nothing is ringed. */
function drawCards(ctx: CanvasRenderingContext2D, area: LaneArea, items: readonly LaneItem[], f: LanesFrame, k: number) {
    if (items.length === 0) return;
    const before = f.beat < 0;
    const now = before ? 0 : Math.max(0, itemAt(items, f.beat));
    const drawn = new Map<number, { slot: CardSlot; opacity: number }>();
    // The farthest first, so a nearer card is never under a farther one's shadow.
    const slots = [...(area.cards ?? [])].sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));
    for (const s of slots) {
        const i = now + s.offset;
        if (i < 0 || i >= items.length) continue;
        const item = items[i];
        const lit = s.offset === 0 && !before;
        // Before the first beat the first card waits in the "now" place, faded as a card to come.
        const opacity = s.offset === 0 && before ? (area.cards?.find((c) => c.offset === 1)?.opacity ?? 0.7) : s.opacity;
        drawCard(ctx, s, item, f, lit, opacity, area.lane === 'pitch', k);
        drawn.set(i, { slot: s, opacity });
    }
    // A tie under each card that goes on sounding the note before it, as faded as that card.
    for (const [i, d] of drawn) {
        const prev = drawn.get(i - 1);
        if (items[i].tied && prev) drawTie(ctx, prev.slot, d.slot, d.opacity, k);
    }
}

function drawCard(ctx: CanvasRenderingContext2D, s: CardSlot, item: LaneItem, f: LanesFrame, lit: boolean, opacity: number, badge: boolean, k: number) {
    const r = cardRect(s);
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = '#ffffff';
    if (lit) {
        ctx.shadowColor = 'rgba(27, 23, 64, 0.25)';
        ctx.shadowBlur = 10 * k;
        ctx.shadowOffsetY = 2 * k;
    }
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.width, r.height, s.corner);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    if (lit) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = RING * k;
        ctx.stroke();
    }
    const pic = f.card(item.card);
    const x = s.cx - s.side / 2, y = s.cy - s.side / 2;
    // A hidden card's picture, length and mask go on a layer of their own first, placed on whole pixels so the picture
    // is drawn as it would be on the frame; the layer is then laid on the frame at the card's fade.
    const stage = f.stage?.hidden(item.at) ? f.stage : undefined;
    const lx = Math.floor(x), ly = Math.floor(y);
    const lw = Math.ceil(x - lx + s.side), lh = Math.ceil(y - ly + s.side);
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
        const fit = Math.min(s.side / pic.width, s.side / pic.height);
        const dw = pic.width * fit, dh = pic.height * fit;
        on.imageSmoothingEnabled = true;
        on.imageSmoothingQuality = 'high';
        on.drawImage(pic.image, ox + (s.side - dw) / 2, oy + (s.side - dh) / 2, dw, dh);
    }
    // A bell says how long it is held, as Create's video draws it; a rest's card is the Shh, which has no length to show.
    if (badge && item.card !== REST_CARD) drawNoteBadge(on, item.beats, ox + s.side * 0.115, oy + s.side * 0.115, s.side * 0.2, s.side * 0.2);
    if (stage) drawContentMask(on, stage.cardColour(item.card), ox, oy, s.side, s.side, stage.mode(item.at), stage.wordBand, k);
    if (layer) {
        ctx.drawImage(layer.canvas, 0, 0, lw, lh, lx, ly, lw, lh);
        layer.restore();
    }
    ctx.restore();
}

/** A tie, as a slur under two cards: from under the first card's middle to under the second's, thick in the middle. */
function drawTie(ctx: CanvasRenderingContext2D, a: CardSlot, b: CardSlot, opacity: number, k: number) {
    const ra = cardRect(a), rb = cardRect(b);
    const x0 = a.cx + a.side * 0.15, x1 = b.cx - b.side * 0.15;
    const y0 = ra.y + ra.height - a.pad, y1 = rb.y + rb.height - b.pad;
    const low = Math.max(ra.y + ra.height, rb.y + rb.height) + 9 * k;
    const mid = (x0 + x1) / 2;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = INK;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(mid, low, x1, y1);
    ctx.quadraticCurveTo(mid, low - 5 * k, x0, y0);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
}

// ---- The stave ----

/** The line of stave the beat's box is on, its box lit; in the rows it slides so the box is in the "now" column, the lines either side drawn on. */
function drawStave(ctx: CanvasRenderingContext2D, st: StavePlace, area: Rect, f: LanesFrame, k: number) {
    const before = f.beat < 0;
    const beat = before ? 0 : f.beat;
    const box = f.stave.boxOf(beat);
    const line = box && f.stave.line(box.line);
    if (!box || !line || line.width <= 0 || line.height <= 0) return;
    let scale: number, x0: number;
    const y0 = (h: number) => st.cy - h / 2;
    let from = box.line, to = box.line;
    if (st.fit === 'slide') {
        scale = st.height / line.height;
        x0 = st.cx - (box.rect.x + box.rect.width / 2) * scale;
        // The lines either side, as far as the lane reaches.
        const lineW = line.width * scale;
        while (from > 0 && x0 - (box.line - from) * lineW > area.x) from--;
        while (f.stave.line(to + 1) && x0 + (to + 1 - box.line) * lineW < area.x + area.width) to++;
    } else {
        scale = Math.min(st.height / line.height, st.maxWidth / line.width);
        x0 = st.cx - (line.width * scale) / 2;
    }
    const top = y0(line.height * scale);
    const xOf = (n: number) => x0 + (n - box.line) * line.width * scale;
    // White paper under the lines, its ends the tune's first and last line's.
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(27, 23, 64, 0.18)';
    ctx.shadowBlur = 8 * k;
    ctx.beginPath();
    ctx.roundRect(xOf(from) - 6 * k, top, xOf(to + 1) - xOf(from) + 12 * k, line.height * scale, 8 * k);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (let n = from; n <= to; n++) {
        const l = f.stave.line(n);
        if (l?.picture) ctx.drawImage(l.picture.image, xOf(n), top, l.width * scale, l.height * scale);
    }
    ctx.restore();
    const rectOf = (b: { line: number; rect: Rect }): Rect => ({ x: xOf(b.line) + b.rect.x * scale, y: top + b.rect.y * scale, width: b.rect.width * scale, height: b.rect.height * scale });
    if (f.stage) {
        for (let b = 0; b < f.lanes.beats; b++) {
            if (!f.stage.hidden(b)) continue;
            const at = f.stave.boxOf(b);
            if (!at || at.line < from || at.line > to) continue;
            const r = rectOf(at);
            drawContentMask(ctx, f.stage.boxColour(b), r.x, r.y, r.width, r.height, f.stage.mode(b), f.stage.wordBand, k);
        }
    }
    if (!before) paintLitBox(ctx, rectOf(box), f.stave.colours, scale);
}

// ---- Labels, lines between, the about square ----

function drawLabel(ctx: CanvasRenderingContext2D, l: Label, name: string, icon: Picture | undefined, k: number) {
    ctx.save();
    ctx.font = `700 ${l.font}px ${FONT}`;
    const w = labelWidth(l, ctx.measureText(name).width);
    const p = labelParts(l);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(l.x, l.cy - l.height / 2, w, l.height, l.height / 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.iconX + l.icon / 2, p.iconCy, l.icon / 2, 0, Math.PI * 2);
    ctx.fill();
    if (icon && icon.width > 0 && icon.height > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.iconX + l.icon / 2, p.iconCy, l.icon / 2 - k, 0, Math.PI * 2);
        ctx.clip();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(icon.image, p.iconX + k, p.iconCy - l.icon / 2 + k, l.icon - 2 * k, l.icon - 2 * k);
        ctx.restore();
    }
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(name, p.textX, l.cy + k);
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
