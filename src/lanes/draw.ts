// Drawing a lanes frame: one tune shown three ways at once, every card in the column of its own beat (src/lanes/layout.ts
// says where everything goes; src/teach/lanes.ts says which card each beat is).
//
//   Rhythm    the syllable cards said, each over its note: a held card's length a soft bar along its beats, as the stave
//             shows a held note, and a tie under two cards that are one note held over a bar line
//   Notation  the tune's stave, drawn as Notation draws it at the lanes' spacing, its beat's box lit as the sheet lights it
//   Pitch     one bell a note, under its note, its whole length on it in the corner and as a soft bar along its beats
//
// A page of whole bars is shown. The beat now is lit in its column in every lane, as its box on the stave is; the card
// sounding is ringed, those already sung are faded, and those to come are clear. The page turns at a bar line.
//
// A note is struck once, and the ring is on the card it is struck on for as long as it sounds: the beat's column moves
// on, lit, and the ring stays (the owner, 22 December 2026: "Keep the sounding card ringed while the yellow beat highlight
// advances. On held beats, highlight the continuation column rather than creating a duplicate sounding card"). A card
// that only goes on sounding a note struck before it is never ringed, and is drawn so that it cannot be taken for a fresh
// attack: paler, its edge in dashes, and tied to what it goes on from ("Keep tied continuations visually distinct from
// fresh attacks"). There are two kinds:
//   - a rhythm card tied to the one before it: the rhythm is split at a bar line, as the stave splits it;
//   - a bell written again at the start of a line or a page that its note is held over onto, as a note is written again
//     over a line's end ("One bell per sounding note"; "Repeat a tied bell only when a line/page wrap requires it").
//
// The lanes' labels and the ring are the app's dark ink, not the canon's voice colours, which would read as bell colours.
//
// A stage of the scaffold hides beats, each in a look: its picture, its word, or both. A card's picture is over its word;
// on the stave a beat's picture is its box and its word is the pitch written under its note. The covers are the sheet's
// own masks. What a stage shows is worked out in one place for the cards (stagedItems) and one for the stave
// (stagedScene), by one rule (the owner, 22 December 2026: "suppress ties or fragments that would disclose information
// intentionally hidden from pupils"):
//   - a cover stands on each beat whose picture the stage hides, in every lane, and nowhere else;
//   - a note is drawn up to its first such beat, as a note that ends there: no card, note, tie or bar of it from there
//     on, its ring and its fade ending there, and a bell saying the length of what is left in sight;
//   - a beat whose word alone is hidden has its word covered, and nothing else changes.
//
// Draws on the context it is given; the pictures and the colours of the masks come from the caller.

import { LINE, lineScene, paintLine, together, type DrawnRhythm, type Together } from '../notation/rhythm-line';
import { FREE, STAVE_PAGE, boxOf, cutOf, keyOfTune, staveTop, type DrawnTune, type OwnBeats } from '../notation/stave-board';
import { brokenRhythmOf, topOfFirst, withBrokenBeats } from '../notation/stave-broken';
import { HOLD, NOTE, paintLitBox, paintScene, sceneUpTo, staveScene, type Scene, type SceneHead } from '../notation/stave-page';
import { drawContentMask, type ResolvedMaskMode } from '../scaffold';
import { REST_CARD, type LaneItem, type Lanes } from '../teach/lanes';
import { drawNoteBadge } from '../teach/note-badge';
import {
    CARD, HEAD, ICON_FRAME, LANE_NAMES, LIT_PAD, PAST_OPACITY, RING, STAVE_REACH, TIED, barLinesIn, boundaryOf, boxRectOf, cardRectOf, columnOf, headIn, headLinesMost,
    headNameRoom, labelWidth, lanesGeometry, lineBeats, lineSpan, nameRectOf, pageOf, partsGeometry, pictureCorner,
    type Label, type LaneName, type LanePlace, type LanesGrid, type LanesStyle, type PartsFit, type PartsGeometry, type PartsShape, type Rect,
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
    /** The tune as the stave draws it (one written on the stave, or a board of cards, which has no bars), and its cards. */
    readonly tune: DrawnTune;
    readonly lanes: Lanes;
    /** The beat sounding (its box lit), or -1 before the first. */
    readonly beat: number;
    readonly background: string;
    /** A card's picture, or undefined while it loads (its white card is drawn empty). */
    readonly card: (id: string) => Picture | undefined;
    /** The picture of a section, for its lane's label. */
    readonly icon: (lane: LaneName) => Picture | undefined;
    readonly stage?: LanesStage;
    /** The grid's fourth square: the tune's title, and under it its time and its key, or the key alone for a board, which has no time (''). */
    readonly about: { readonly title: string; readonly time: string; readonly key: string };
}

/**
 * What a lane's drawing takes from its frame. A tune's three lanes all take the same (drawLanes); the lanes of a piece of
 * several parts each take their own (drawParts): a part that is waiting or has finished has no box of its own lit.
 */
export interface LaneLook {
    /** The beat lit in this lane (its column, or its box on the stave), or -1 for none. */
    readonly lit: number;
    /** The beat its cards are sung, sounding or to come by; -1 before the first. */
    readonly now: number;
    /** How far the lane's music reaches, in beats. */
    readonly beats: number;
    /** Whether the stave's notes have the scale's colours: the lit box is then drawn as the sheet draws it over colours. */
    readonly colours: boolean;
    readonly stage?: LanesStage;
    readonly card: (id: string) => Picture | undefined;
    /**
     * On the stave of a part of a piece: the beats that are the part's own, from the beat it comes in on to the beat it
     * has finished by. The stave fills a box with no note in it with a rest; before a part has come in, and after it has
     * finished, there is no rest to write, since neither is resting: none is drawn there (restsOf).
     */
    readonly own?: OwnBeats;
    /** Where a card's length is written on it: the top right, for cards with a clef at their left; the top left where left out. */
    readonly corner?: 'top-right';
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

/** How a stage hides something, or null where it is shown. */
export type Hides = ResolvedMaskMode | null;

/** How a stage hides beat `b`: the look chosen for that beat, or null where it is shown (and with no stage). */
export const lookAt = (stage: LanesStage | undefined, b: number): Hides => (stage?.hidden(b) ? stage.mode(b) : null);

/** Whether a look covers the picture (a card's, and its length with it; on the stave, a beat's box) and whether it covers the word. */
export const coversPicture = (h: Hides): boolean => h === 'blank' || h === 'word';
export const coversWord = (h: Hides): boolean => h === 'blank' || h === 'symbol';
/** A look that covers the word and leaves the picture, or null: all that a stage does to a card it goes on showing. */
const wordAlone = (h: Hides): Hides => (coversWord(h) && !coversPicture(h) ? h : null);

/**
 * For each beat of a tune, the beat its note is drawn up to at a stage: the first of the note's beats whose picture the
 * stage hides, or Infinity where it hides none of them. A silent beat is a note of its own.
 */
export function cutBeats(tune: DrawnTune, beats: number, look: (beat: number) => Hides): number[] {
    const out = Array.from({ length: Math.max(0, beats) }, (_, b) => (coversPicture(look(b)) ? b : Infinity));
    for (const n of tune.notes) {
        if (n.step === null) continue;
        const end = Math.min(n.at + n.beats, out.length);
        let cut = n.at;
        while (cut < end && !coversPicture(look(cut))) cut++;
        for (let b = n.at; b < end; b++) out[b] = cut < end ? cut : Infinity;
    }
    return out;
}

/** A card as a stage shows it. */
export interface StagedItem extends LaneItem {
    /** How the stage hides it: a cover's look, the word's alone on a card that is shown, or null. */
    readonly hides: Hides;
    /** The beats a bell's badge says, where they are not the beats it is drawn for: see stagedItems. */
    readonly says?: number;
}

/**
 * A lane's cards as a stage shows them (`look`: how it hides each beat). For each note, which is a card and the cards
 * tied on to it:
 *   - the note is drawn up to the first of its beats whose picture is hidden: the cards that start before it, the last
 *     of them ending there. They are a note that ends there, so its ring and its fade end there too, and nothing ties
 *     it to what is hidden;
 *   - a cover stands on each of the note's beats, from there on, whose picture is hidden, and nothing else of the note
 *     is shown. A cover is the card that starts on its beat, in the beat's look; on a beat a card is only held through,
 *     where no word is written, it is a blank cover whatever the look. It is drawn for the beats up to the next cover or
 *     the note's end, which is how long it is ringed;
 *   - a card that is shown has its word covered where the stage hides its beat's word alone.
 * `oneCard` is for the bells, one card a note: a bell is cut as the stave cuts its note, so its cards start at the note's
 * first beat and at each bar line (`bar` beats a bar). A bell that is cut says, on its badge, the length of the notes
 * left in sight on the stave, which writes a note once in each bar: the one written in the bar the cut falls in starts
 * before the cut, so it is in sight, and says all its length in that bar (`says`, where that is more than the beats the
 * bell is drawn for).
 */
export function stagedItems(items: readonly LaneItem[], look: (beat: number) => Hides, bar: number, oneCard: boolean): StagedItem[] {
    const hidden = (b: number) => coversPicture(look(b));
    const out: StagedItem[] = [];
    for (let i = 0; i < items.length;) {
        let j = i;
        while (items[j + 1]?.tied) j++;
        const note = items.slice(i, j + 1);
        i = j + 1;
        const end = note[note.length - 1].at + note[note.length - 1].beats;
        let cut = note[0].at;
        while (cut < end && !hidden(cut)) cut++;
        for (const it of note) {
            if (it.at >= cut) break;
            const beats = Math.min(it.beats, cut - it.at);
            // The note written in the bar the cut is in starts before the cut, so it is in sight: the badge counts it whole.
            const says = oneCard && cut < end ? Math.min((Math.floor((cut - 1) / bar) + 1) * bar, end) - it.at : beats;
            out.push({ ...it, beats, hides: wordAlone(look(it.at)), ...(says !== beats ? { says } : {}) });
        }
        const covers: number[] = [];
        for (let b = cut; b < end; b++) if (hidden(b)) covers.push(b);
        covers.forEach((b, n) => {
            const under = note.filter((it) => it.at <= b).pop()!;
            const starts = under.at === b || (oneCard && b % bar === 0);
            out.push({ at: b, beats: (covers[n + 1] ?? end) - b, card: under.card, tied: false, hides: starts ? look(b) : 'blank' });
        });
    }
    return out;
}

/** The page a frame shows: the first before the first beat, the last after the music ends. */
export const shownPage = (g: LanesGrid, beat: number, beats: number): number => pageOf(g.layout, Math.min(Math.max(beat, 0), Math.max(beats - 1, 0)));

/** Draw a lanes frame `w` by `h` pixels. */
export function drawLanes(ctx: CanvasRenderingContext2D, w: number, h: number, f: LanesFrame): void {
    const g = lanesGeometry(f.style, w, h, f.tune.time, keyOfTune(f.tune));
    const k = g.k;
    const page = shownPage(g, f.beat, f.lanes.beats);
    // One tune three ways: every lane is lit on the same beat, and reaches as far as the tune does. After the tune's last
    // beat, that beat stays lit.
    const now = f.beat >= 0 ? Math.min(f.beat, f.lanes.beats - 1) : -1;
    const look: LaneLook = { lit: now, now, beats: f.lanes.beats, colours: f.tune.colours, stage: f.stage, card: f.card };
    ctx.save();
    ctx.fillStyle = f.background;
    ctx.fillRect(0, 0, w, h);
    for (const area of g.areas) {
        ctx.save();
        clipTo(ctx, area.rect);
        ctx.fillStyle = washOf(f.background, LANE_HUES[area.lane]);
        ctx.fillRect(area.rect.x, area.rect.y, area.rect.width, area.rect.height);
        if (area.lane === 'notation') drawStave(ctx, g, area, f.tune, look, page);
        // A bell says how long its note is, and is cut where the stave cuts its note; a rhythm's card is not.
        else drawCards(ctx, g, area, area.lane === 'rhythm' ? f.lanes.rhythm : f.lanes.bells, look, page, area.lane === 'pitch');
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
 * `head` is the item's own first beat; a card that is not is the item held over from the line before, written again.
 */
export interface Placed<T extends LaneItem = LaneItem> {
    readonly item: T;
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
export function placedOn<T extends LaneItem>(items: readonly T[], perLine: number, perPage: number, page: number): Placed<T>[] {
    const first = page * perPage, end = first + perPage;
    const out: Placed<T>[] = [];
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

/** Whether a card only goes on sounding a note struck before it: tied to the card before it, or written again over a line's end. */
export const goesOn = (p: Placed): boolean => !p.head || p.item.tied;

/** The beat after the last of the note a card is of: the end of the last card tied on to it, or its own. */
export function noteEndOf(items: readonly LaneItem[], index: number): number {
    let i = index;
    while (items[i + 1]?.tied) i++;
    return items[i].at + items[i].beats;
}

/**
 * Whether a card has been sung (faded), is sounding (ringed) or is to come, at `beat` (-1 before the first: all to come).
 * The card a note is struck on sounds for as long as the note does: through the cards tied on to it, and the beats it is
 * held over onto the next line or page. A card that only goes on from it is never the one sounding. All of a note's
 * cards are faded together, once it has ended.
 */
export function stateOf(p: Placed, beat: number, items: readonly LaneItem[]): 'past' | 'now' | 'next' {
    if (beat < 0) return 'next';
    if (noteEndOf(items, p.index) <= beat) return 'past';
    return !goesOn(p) && p.item.at <= beat ? 'now' : 'next';
}

// ---- Cards ----

/**
 * A lane of cards: the lit column, the bar lines, each card with its length, and the ties between cards. `lengths`: each
 * card is a note that says how long it is, as a bell does, and is cut where the stave cuts its note.
 */
function drawCards(ctx: CanvasRenderingContext2D, g: LanesGrid, area: LanePlace, items: readonly LaneItem[], lane: LaneLook, page: number, lengths: boolean) {
    if (!area.cards || items.length === 0) return;
    const k = g.k;
    const { perLine, perPage, time } = g.layout;
    const look = (b: number): Hides => lookAt(lane.stage, b);
    // The lane's cards, or at a stage what the stage shows of them: from here on a cover is a card like any other.
    // A bell is cut where the stave cuts its note: at a bar line, or at a line's end in a tune with no bars.
    const cards: readonly StagedItem[] = lane.stage ? stagedItems(items, look, cutOf(time, perLine), lengths) : items.map((it) => ({ ...it, hides: null }));
    // The beat now is lit in its column, as its box on the stave is, before the cards are drawn over it.
    const beat = lane.now;
    if (lane.lit >= 0 && pageOf(g.layout, lane.lit) === page) {
        const r = cardRectOf(g, area, lane.lit), c = columnOf(g, area, lane.lit);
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
        paintLitBox(ctx, lit, lane.colours, g.scale);
    }
    drawBarLines(ctx, g, area, page, lane.beats);
    // A cover is one colour in a lane, whatever it hides: the colour of the lane's first note's card. Covered in its own
    // card's colour, a hidden rest would be told from a hidden bell by its cover. A word covered alone is covered in
    // its own card's colour, as the sheet covers it: its picture is in sight beside it.
    const coverAs = items.find((it) => it.card !== REST_CARD)?.card ?? REST_CARD;
    const shown = placedOn(cards, perLine, perPage, page)
        // A cover stands on the beat it hides and nowhere else: it is not written again over a line's or a page's end.
        .filter((p) => p.head || !coversPicture(p.item.hides))
        .map((p) => {
            const state = stateOf(p, beat, cards);
            // A card written again over a line's end has its word again: covered where the stage hides that beat's word.
            const hides = p.head ? p.item.hides : wordAlone(look(p.from));
            return { p, state, opacity: state === 'past' ? PAST_OPACITY : 1, rect: cardRectOf(g, area, p.from), hides, cover: coversPicture(hides) };
        });
    for (const { p, state, opacity, rect, hides, cover } of shown) {
        // A cover says nothing of what is under it: no bar along its beats, and no length.
        if (p.beats > 1 && !cover) drawHold(ctx, g, area, p, rect, opacity);
        drawCard(ctx, rect, p.item.card, lane, {
            now: state === 'now', opacity, hides, maskAs: cover ? coverAs : p.item.card, tied: goesOn(p),
            // A bell says how long its note is, once, where it is struck; a rest's card is the Shh, with no length to show.
            badge: lengths && p.head && !cover && p.item.card !== REST_CARD ? p.item.says ?? p.item.beats : 0,
        }, k);
    }
    // A tie under a card that goes on sounding the note before it: whole where both are on one line, and in two halves
    // over a line's end, as the stave draws a tie. A stage has already cut a note where it hides it, so no tie reaches a
    // cover; and a cover, though it is drawn for the beats it is ringed through, is tied to nothing.
    const span = lineSpan(g, area);
    for (const { p, rect, opacity, cover } of shown) {
        if (cover) continue;
        const before = p.head && p.item.tied ? shown.find((s) => s.p.index === p.index - 1 && s.p.line === p.line) : undefined;
        if (before) tie(ctx, before.rect, rect, opacity, k);
        else if (p.tieIn) tie(ctx, null, rect, opacity, k, span.from);
        if (p.tieOut) tie(ctx, rect, null, opacity, k, span.to);
    }
}

/** The bar lines between the bars of each line of cards, faint, so the lanes' bars are the stave's. */
function drawBarLines(ctx: CanvasRenderingContext2D, g: LanesGrid, area: LanePlace, page: number, beats: number) {
    const { perLine, perPage, time } = g.layout;
    // A tune with no bars has no bar lines, in any lane.
    if (!area.cards || time === FREE) return;
    const k = g.k, half = area.cards.side / 2 + (LIT_PAD + RING) * k;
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
function drawHold(ctx: CanvasRenderingContext2D, g: LanesGrid, area: LanePlace, p: Placed, card: Rect, opacity: number) {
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

/** How a card is drawn. */
interface CardLook {
    /** Sounding: ringed. */
    readonly now: boolean;
    readonly opacity: number;
    /** It goes on sounding a note struck before it: paler, its edge in dashes (TIED). Never with `now`, and never a cover. */
    readonly tied: boolean;
    /** How a stage hides it. */
    readonly hides: Hides;
    /** The card whose colour its mask is: see drawCards. */
    readonly maskAs: string;
    /** The beats its badge says (a bell's whole length), or 0 for no badge. */
    readonly badge: number;
}

/** A card's length on its picture: a square this share of the picture's side, this far in from its top and from its side. */
const BADGE = { side: 0.2, inset: 0.115 } as const;

function drawCard(ctx: CanvasRenderingContext2D, r: Rect, card: string, f: Pick<LaneLook, 'card' | 'stage' | 'corner'>, look: CardLook, k: number) {
    const { now, opacity, tied } = look;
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
    } else if (tied) {
        // No ring for a card that goes on: a thin edge in dashes, whatever the beat.
        ctx.strokeStyle = INK;
        ctx.lineWidth = TIED.edge * k;
        ctx.setLineDash(TIED.dash.map((d) => d * k));
        ctx.stroke();
        ctx.setLineDash([]);
    }
    // The picture inside the card's white edge.
    const inset = r.width * CARD.edge;
    const side = r.width - 2 * inset;
    const x = r.x + inset, y = r.y + inset;
    const pic = f.card(card);
    // A hidden card's picture, length and mask go on a layer of their own first, placed on whole pixels so the picture
    // is drawn as it would be on the frame; the layer is then laid on the frame at the card's fade.
    const stage = look.hides ? f.stage : undefined;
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
    // The picture's corners are round, as the card's are (pictureCorner): the picture, its length and its cover are cut
    // to them, so a covered card has the corners of one that is shown.
    on.save();
    on.beginPath();
    on.roundRect(ox, oy, side, side, pictureCorner(r.width, k));
    on.clip();
    if (pic && pic.width > 0 && pic.height > 0) {
        const fit = Math.min(side / pic.width, side / pic.height);
        const dw = pic.width * fit, dh = pic.height * fit;
        on.imageSmoothingEnabled = true;
        on.imageSmoothingQuality = 'high';
        // A card that goes on is paler on its white back. A layer is laid on the frame at the card's fade, so on a layer
        // the picture is at its own strength alone.
        const whole = layer ? 1 : opacity;
        if (tied) on.globalAlpha = whole * TIED.picture;
        on.drawImage(pic.image, ox + (side - dw) / 2, oy + (side - dh) / 2, dw, dh);
        if (tied) on.globalAlpha = whole;
    }
    // A bell's length, as Create's video draws it: in the corner the set's pictures leave free (make-board.ts), which is
    // the top left, or the top right of a stave card, whose clef is at its left.
    if (look.badge > 0) {
        const across = f.corner === 'top-right' ? side * (1 - BADGE.inset - BADGE.side) : side * BADGE.inset;
        drawNoteBadge(on, look.badge, ox + across, oy + side * BADGE.inset, side * BADGE.side, side * BADGE.side);
    }
    if (stage && look.hides) drawContentMask(on, stage.cardColour(look.maskAs), ox, oy, side, side, look.hides, stage.wordBand, k);
    on.restore();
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
export function laneScene(tune: DrawnTune, g: LanesGrid, page: number, beats: number, own?: OwnBeats, alike?: Together): Scene {
    return sceneUpTo(withBrokenBeats(staveScene(tune, page, {}, g.layout, own), tune, alike), beats);
}

/**
 * A page's stave as a stage shows it (`look`: how it hides each beat; `cut`: the beat each beat's note is drawn up to,
 * from cutBeats). A note is drawn up to its first beat whose picture is hidden: no head of it from there on, no tie to
 * one, and the bar along its beats stops before it. What stands in a hidden box is not drawn under its cover, since a
 * stem, a ledger line and a whole bar's rest reach past what a cover hides: so a rest silent through a hidden beat is
 * not drawn. Where a beat's word is hidden, the pitch written under its note is not drawn. (A beat of several notes is
 * whole inside its box, so its cover hides all of it. Only a piece has such a tune, and a piece hides nothing.)
 */
export function stagedScene(scene: Scene, look: (beat: number) => Hides, cut: readonly number[]): Scene {
    const upTo = (b: number) => cut[b] ?? Infinity;
    const hidden = (b: number) => coversPicture(look(b));
    return {
        ...scene,
        heads: scene.heads.filter((h) => h.at < upTo(h.at)),
        holds: scene.holds.flatMap((h) => {
            const end = Math.min(h.at + h.beats, upTo(h.at));
            if (end === h.at + h.beats) return [h];
            // Its head hidden, or no box left that it is held through.
            if (end <= h.at + 1) return [];
            const last = boxOf(scene.layout, end - 1).rect;
            return [{ ...h, beats: end - h.at, to: last.x + last.width - HOLD.end * S }];
        }),
        ties: scene.ties.filter((t) => t.joins[1] < upTo(t.joins[1])),
        rests: scene.rests.filter((r) => !Array.from({ length: r.beats }, (_, i) => r.at + i).some(hidden)),
        names: scene.names.filter((n) => !coversWord(look(n.at))),
    };
}

/**
 * White paper in a lane, as long and as deep as what is written on it: `right` is where that ends, and `top` the top
 * line of its last stave, in the page's own pixels, which `write` draws it in. It gives back the paper.
 */
function drawPaper(ctx: CanvasRenderingContext2D, g: LanesGrid, area: LanePlace, room: Rect, right: number, top: number, write: () => void): Rect {
    const k = g.k, sc = g.scale;
    const paper: Rect = {
        x: room.x, y: room.y,
        width: Math.min(room.width, area.origin.x + (right + STAVE_PAGE.band.side * S) * sc - room.x),
        height: Math.min(room.height, area.origin.y + (top + STAVE_REACH.below * S) * sc - room.y),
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
    write();
    ctx.restore();
    return paper;
}

/**
 * The stave: the page's lines on white paper, what a stage hides covered (a beat's box, and the pitch under it), and
 * the beat now's box lit. It gives back the paper it drew, or null where this page has none.
 */
function drawStave(ctx: CanvasRenderingContext2D, g: LanesGrid, area: LanePlace, tune: DrawnTune, lane: LaneLook, page: number, alike?: Together): Rect | null {
    if (!area.paper) return null;
    const k = g.k, sc = g.scale;
    const look = (b: number): Hides => lookAt(lane.stage, b);
    const whole = laneScene(tune, g, page, lane.beats, lane.own, alike);
    const scene = lane.stage ? stagedScene(whole, look, cutBeats(tune, lane.beats, look)) : whole;
    if (scene.staves.length === 0) return null;
    const right = Math.max(...scene.staves.map((st) => st.right)), lastTop = Math.max(...scene.staves.map((st) => st.top));
    const paper = drawPaper(ctx, g, area, area.paper, right, lastTop, () => paintScene(ctx, scene, true));
    const first = page * g.layout.perPage;
    const last = Math.min(first + g.layout.perPage, lane.beats);
    const stage = lane.stage;
    if (stage) {
        // On the stave a beat's picture is its box and its word is the pitch under its note, which is outside the box: each
        // is covered whole where the beat's look covers it, in the box's colour.
        const named = new Set(whole.names.map((n) => n.at));
        for (let b = first; b < last; b++) {
            const hides = look(b);
            if (coversPicture(hides)) {
                const r = boxRectOf(g, area, b);
                drawContentMask(ctx, stage.boxColour(b), r.x, r.y, r.width, r.height, 'blank', stage.wordBand, k);
            }
            if (coversWord(hides) && named.has(b)) {
                const r = nameRectOf(g, area, b);
                drawContentMask(ctx, stage.boxColour(b), r.x, r.y, r.width, r.height, 'blank', stage.wordBand, k);
            }
        }
    }
    if (lane.lit >= first && lane.lit < last) paintLitBox(ctx, boxRectOf(g, area, lane.lit), lane.colours, sc);
    return paper;
}

/**
 * A rhythm on one line, on white paper as a stave is, with the beat now's box lit. `alike` is what all the lines in the
 * frame have in common (together). It gives back the paper it drew and the heads on it, or null where this page has none.
 */
function drawLine(ctx: CanvasRenderingContext2D, g: LanesGrid, area: LanePlace, rhythm: DrawnRhythm, lane: LaneLook, page: number, alike: Together): { paper: Rect; heads: readonly SceneHead[] } | null {
    const scene = area.paper ? lineScene(rhythm, page, g.layout, lane.beats, lane.own, alike) : null;
    if (!area.paper || !scene) return null;
    const paper = drawPaper(ctx, g, area, area.paper, scene.right, staveTop(0), () => paintLine(ctx, scene));
    if (scene.boxes.some((b) => b.index === lane.lit)) paintLitBox(ctx, boxRectOf(g, area, lane.lit), lane.colours, g.scale);
    return { paper, heads: scene.heads };
}

/**
 * What plays a rhythm, under its line, where the pitches of a tune are written under its stave (asked for by the owner on
 * 29 December 2026). Once in a frame, at the left of its paper; where a timeline is scrolled, at the left of what is in
 * sight of it (`sight`), so that it is always there to be read. It lies on paper of its own, from under the beats' boxes
 * down, over what may run under it there: the veil of a part that waits, and the lines where one starts again. A part of
 * one beat can be shorter than the name of what plays it: the name's own paper then goes on past the music's, and where
 * the whole drawing (`w` wide) ends before the name does, the name is written as much smaller as it must be.
 */
function drawPlays(ctx: CanvasRenderingContext2D, g: LanesGrid, area: LanePlace, paper: Rect, plays: string, sight: number, w: number) {
    const P = STAVE_PAGE, u = S * g.scale, down = (spaces: number) => area.origin.y + staveTop(0) * g.scale + spaces * u;
    const pad = P.name.size * u * 0.45, corner = 8 * g.k, write = (size: number) => { ctx.font = `700 ${size}px ${FONT}`; return ctx.measureText(plays).width; };
    ctx.save();
    const whole = write(LINE.plays * u), room = w - paper.x - 2 * pad;
    const wide = 2 * pad + (whole > room ? write((LINE.plays * u * room) / whole) : whole);
    const left = Math.max(paper.x, Math.min(Math.max(paper.x, sight), paper.x + paper.width - wide));
    const top = down(P.box.top + P.box.height + 0.1), tall = paper.y + paper.height - top;
    ctx.beginPath();
    if (wide <= paper.width) {
        // Inside the paper's own round corners.
        ctx.roundRect(paper.x, paper.y, paper.width, paper.height, corner);
        ctx.clip();
        ctx.beginPath();
    }
    ctx.fillStyle = '#ffffff';
    ctx.roundRect(left, top, wide, tall, wide <= paper.width ? 0.5 * u : corner);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(plays, left + pad, down(P.name.y));
    ctx.restore();
}

// ---- One piece, several parts ----

/** A lane of a piece of several parts: one part, under its own name. */
export interface PartsLane {
    /** The part's name, at its head. */
    readonly name: string;
    /** The lane's colour, mixed a little into the background as a tune's lanes' are. */
    readonly hue: string;
    /**
     * The picture at its head, in a video: a card of its music, or (`logo`) its section's round logo. No picture for none,
     * and while it loads. `sign` is a small one on its corner, for what is so of the part in this video: that it is not heard.
     */
    readonly head: { readonly picture: Picture | undefined; readonly logo: boolean; readonly sign?: Picture };
    /**
     * What it shows. Cards, each on its beat of the piece: `lengths` where each is a note that says how long it is, as a
     * bell does (`corner`: where on the card, the top left where left out); `ties` where they are tied to each other, as
     * a rhythm's are, and room is kept under them for the tie.
     * Or its tune on the stave. Or its rhythm on one line, with what `plays` it to be written under it (nothing where '').
     * Or null, for a part that cannot be shown so: its lane has its name and nothing else.
     */
    readonly content:
        | { readonly as: 'cards'; readonly items: readonly LaneItem[]; readonly lengths: boolean; readonly ties: boolean; readonly corner?: 'top-right' }
        | { readonly as: 'stave'; readonly tune: DrawnTune }
        | { readonly as: 'line'; readonly rhythm: DrawnRhythm; readonly plays: string }
        | null;
    /** How far its music reaches, in beats of the piece. */
    readonly beats: number;
    /**
     * Where the part lies in the piece (placementOf, src/music/arrangement.ts): the beat it comes in on, the beat after the
     * last it plays or rests through, and each beat it starts again on. Before `from` it is waiting, and from `to` on it
     * has finished: neither is a rest, and each is drawn as what it is.
     */
    readonly from: number;
    readonly to: number;
    readonly repeats: readonly number[];
}

export interface PartsFrame {
    /** Beats in a bar, or null for a piece with no bars. */
    readonly time: number | null;
    /** How many beats the piece lasts. */
    readonly beats: number;
    /** The beat sounding, or -1 before the first. */
    readonly beat: number;
    /** The lanes, the first at the top. */
    readonly lanes: readonly PartsLane[];
    readonly background: string;
    /** A card's picture, or undefined while it loads (its white card is drawn empty). */
    readonly card: (id: string) => Picture | undefined;
    /** How the lanes are fitted into the frame (PartsFit): a page of a video where left out, or a timeline of the whole piece. */
    readonly fit?: PartsFit;
    /** Where what is in sight of the frame begins, across it, in its pixels: its left edge where left out. A timeline is scrolled. */
    readonly sight?: number;
    /** Which of the piece's pages is shown, from 0: the one the beat is on where left out. Another has nothing lit, and what is past on it is faded. */
    readonly page?: number;
    /** The piece is over: nothing is lit, and all of it is past. (Without this its last beat stays lit, as a tune's does.) */
    readonly over?: boolean;
    /**
     * The frame is a line of a printed page. A stave may be all there is on it, so where the piece ends is marked on the
     * stave's own paper; and its lanes may be low, so cards leave room over them for which time through it is.
     */
    readonly printed?: boolean;
}

/**
 * A part's lane's colour, by its place among the lanes: the first four are a tune's three lanes' and the about square's,
 * so cards over a stave over cards are coloured as a tune's lanes are; a fifth lane starts them again.
 */
export const PART_HUES: readonly string[] = [LANE_HUES.rhythm, LANE_HUES.notation, LANE_HUES.pitch, LANE_HUES.about];
export const partHue = (index: number): string => PART_HUES[index % PART_HUES.length];
/** A lane's colour made dark enough to be read on its own pale ground: the mark on the beat its part comes in on, and the ring round it in a video without its sound. */
export const strongOf = (hue: string): string => washOf(INK, hue, 0.55);

/**
 * How the states of a part that are not its music are drawn (the owner, 28 December 2026: waiting, a rest and having
 * finished are different, and "must not modify the source phrase"):
 *   - waiting to come in: a muted ground with fine lines across it, every beat of the wait counted as its bar is
 *     counted, from one up to the number of beats in the bar and never down (the owner, 28 December 2026), and a
 *     mark on the beat it comes in on;
 *   - finished: a dimmed, empty ground, darker than any lane's own colour, with nothing written on it. A stave is
 *     drawn in whole bars, so its paper goes on to the end of the bar its part finished in: that stretch is dimmed as
 *     the ground is and is empty too, with no rest in it, since the part's music has none there;
 *   - starting again: a line across the lane where each further time through begins, with which time it is.
 * A rest written in its music is a rest's card or a rest on the stave, as it always was.
 */
export const STATES = {
    /** The colour mixed into the ground of a lane that is waiting, and of one that has finished, and how much of it. */
    grey: '#6b6790', waiting: 0.16, finished: 0.24,
    /** The fine lines across a waiting lane: how far apart, how wide, and how strong, at k = 1. */
    hatch: { step: 9, width: 1.2, alpha: 0.1 },
    /** The veil over a stave's paper where its part is waiting, and where it has finished: how much of the ground's colour is laid over the white. */
    veil: 0.6, veilFinished: 0.8,
    /**
     * The count while a part waits to come in (countOn): its size, and how strong on the beat now and on the others.
     * The others are no fainter than large print may be against the waiting ground (three to one).
     */
    count: { size: 26, now: 0.9, other: 0.5 },
    /** The mark on the beat a part comes in on: its line's width and its flag's size, at marks = 1. */
    entry: { width: 2.5, flag: 12 },
    /** Where a part starts again: a thick line and a thin one, their gap, how strong, and the size of the words beside them. */
    repeat: { thick: 3, thin: 1.2, gap: 3, alpha: 0.6, font: 9 },
} as const;

/** The ruler over a timeline's lanes, and the lines and the playhead that run from it down every lane. */
export const RULER = {
    ground: '#f1eefb',
    /** The beats' numbers and the bars' names: their sizes at marks = 1, and how strong they are but for the beat now's. */
    beat: 14, bar: 12, alpha: 0.72,
    /** A bar line through the lanes, and the double line where the piece ends: widths at marks = 1, and how strong. */
    line: 1.5, lineAlpha: 0.3, end: { thin: 1.5, thick: 4, gap: 3, alpha: 0.55 },
    /** A timeline's fainter line between two beats of one bar: its width at k = 1, and how strong. */
    beatLine: 1, beatLineAlpha: 0.09,
    /** The playhead: the beat now, down every lane, and its number on the ruler. In a video it has a dark line down each side, this wide at marks = 1: seen from the back of a room, and where its yellow is not told from a lane's colour. */
    playhead: 'rgba(255, 214, 51, 0.4)', head: '#ffd633', sides: 1.5,
} as const;

/**
 * The number written on a beat a part is waiting through, or null for a beat it is not waiting through (`from` is the
 * beat it comes in on; 0 is the piece's first). Every beat of the wait is counted, as its bar is counted: one on the
 * bar's first beat, up to the number of beats in the bar, and from one again in the next bar. It is never counted down
 * to the entry, and it starts where the bar does: a part that comes in on the second beat of the second bar of four is
 * counted 1, 2, 3, 4, 1. A piece with no bars has no bar to count, and none is made up for it (a count of four would
 * be one): each beat of the wait has its number in the piece, from the piece's first beat.
 */
export function countOn(beat: number, from: number, time: number | null): number | null {
    if (!Number.isInteger(beat) || beat < 0 || beat >= from) return null;
    return time !== null ? (beat % time) + 1 : beat + 1;
}

/** "2nd", "3rd", "4th": which time through a part's music starts at a line across its lane. */
export function ordinal(n: number): string {
    const tens = n % 100, ones = n % 10;
    if (tens >= 11 && tens <= 13) return `${n}th`;
    return `${n}${ones === 1 ? 'st' : ones === 2 ? 'nd' : ones === 3 ? 'rd' : 'th'}`;
}

/** Whether a part starts again on the line of a printed page that a frame is. */
const startsAgain = (f: Pick<PartsFrame, 'time' | 'fit' | 'page'>, lane: PartsLane): boolean => (
    lane.repeats.some((beat) => Math.floor(beat / lineBeats(f.time, f.fit ?? {})) === (f.page ?? 0)));

/** The lanes' shapes, for their places in a frame (partsGeometry). */
export const partsShapeOf = (f: Pick<PartsFrame, 'time' | 'lanes' | 'fit' | 'page' | 'printed'>): PartsShape => ({
    time: f.time,
    lanes: f.lanes.map((l) => (l.content?.as === 'stave'
        ? { as: 'stave', key: keyOfTune(l.content.tune) }
        : l.content?.as === 'line' ? { as: 'line' }
        : { as: 'cards', ties: l.content?.as === 'cards' && l.content.ties, ...(f.printed && l.repeats.length > 0 ? { times: startsAgain(f, l) ? 'here' : 'elsewhere' } : {}) })),
});

/** The frame's lanes laid out (partsGeometry), for a caller that needs to know where a beat or a lane is in what drawParts draws. */
export const partsGeometryOf = (w: number, h: number, f: Pick<PartsFrame, 'time' | 'lanes' | 'fit' | 'page' | 'printed'>): PartsGeometry => partsGeometry(w, h, partsShapeOf(f), f.fit);

/** Whether a frame is a picture of a video, which turns its pages and is read from the back of a room: a timeline, and a sheet, have a ruler over the lanes. */
const inVideo = (g: PartsGeometry): boolean => g.ruler === 0;

/**
 * What the rhythms on a line, and the broken beats of the tunes, have in common in a frame. They are drawn alike: their
 * heads are one size, and a beat that two of them divide begins at one place in both. (A sound that is a beat or more is in
 * the middle of its box, as a note on the stave is.)
 */
const alikeOf = (lanes: readonly PartsLane[]): Together => together(lanes.flatMap((l) => {
    const rhythm = l.content?.as === 'line' ? l.content.rhythm : l.content?.as === 'stave' ? brokenRhythmOf(l.content.tune) : null;
    return rhythm ? [rhythm] : [];
}));

/**
 * How far down a timeline what a part begins with is written, where that is close to the edge of the beat it comes in on:
 * what stands on that edge, as the part's handle does, ends over it. A rhythm on a line has all its heads at one height. A
 * tune on the stave has something there where it begins with a beat of several notes. Null for any other part: a note of a
 * beat or more is in the middle of its box, and a card has room at its sides.
 */
export function topAtEntry(g: PartsGeometry, f: PartsFrame, index: number): number | null {
    const { content, beats, from } = f.lanes[index];
    const top = content?.as === 'line' ? staveTop(0) + (LINE.y - NOTE.head.ry) * S
        : content?.as === 'stave' ? topOfFirst(laneScene(content.tune, g, 0, beats, undefined, alikeOf(f.lanes)), from)
            : null;
    return top === null ? null : g.areas[index].origin.y + top * g.scale;
}

/**
 * Draw a frame `w` by `h` pixels of a piece of several parts: a lane for each part, every beat of the piece a column
 * down them all. Each lane is drawn as a tune's lanes are (the same cards, stave, ties and faded past), or as a rhythm on
 * one line with what plays it under it, and shows its own music; what is not its music is drawn as what it is (STATES): the wait before it comes in, the empty lane after
 * it has finished, and where it starts again.
 *
 * The beat now is one playhead down every lane, and bar lines run through them all, so what sounds together is seen
 * together. A stave's white paper, and a line's, lies over the playhead: it lights its own box while its part plays or
 * rests, and where the part is waiting or has finished the playhead is drawn again over the paper (drawMarks). With a ruler
 * (a timeline, `fit`), the beats are numbered over the lanes and the bars named. A page of a video has the lanes' heads at
 * its left, and its marks are as large however many lanes there are (`marks`, layout.ts).
 */
export function drawParts(ctx: CanvasRenderingContext2D, w: number, h: number, f: PartsFrame): void {
    const g = partsGeometryOf(w, h, f);
    const k = g.k;
    const page = f.page ?? shownPage(g, f.beat, f.beats);
    // The beats this frame shows: from `first`, a line of them, the piece ending at `end` on it or after it.
    const first = page * g.layout.perPage;
    const view: View = { first, end: f.beats, w };
    // After the piece's last beat, that beat stays lit, as a tune's does, until the piece is said to be over.
    const now = f.over ? Infinity : f.beat >= 0 ? Math.min(f.beat, f.beats - 1) : -1;
    // The lit box is one look down the frame: the sheet's over colours where any stave among the lanes has them.
    const colours = f.lanes.some((l) => l.content?.as === 'stave' && l.content.tune.colours);
    const alike = alikeOf(f.lanes);
    ctx.save();
    ctx.fillStyle = f.background;
    ctx.fillRect(0, 0, w, h);
    f.lanes.forEach((lane, i) => drawGround(ctx, g, g.areas[i], lane, f.background, view));
    if (g.areas.length > 0) {
        if (g.ruler > 0) drawRuler(ctx, g, view, now);
        drawThrough(ctx, g, view, now);
    }
    f.lanes.forEach((lane, i) => {
        const area = g.areas[i];
        const waiting = now < lane.from, ended = now >= lane.to;
        ctx.save();
        clipTo(ctx, area.rect);
        // The playhead lights every lane's column; a stave or a line lights its own box on its paper, while its part is
        // playing or resting. (A part of cards that has finished needs nothing more: every card of it ended at or before the beat now.)
        const look: LaneLook = {
            lit: lane.content !== null && lane.content.as !== 'cards' && !waiting && !ended ? now : -1,
            now, beats: lane.beats, colours, card: f.card, own: { from: lane.from, to: lane.to },
            ...(lane.content?.as === 'cards' && lane.content.corner ? { corner: lane.content.corner } : {}),
        };
        let paper: Rect | null = null, heads: readonly SceneHead[] = [];
        if (lane.content?.as === 'stave') paper = drawStave(ctx, g, area, lane.content.tune, look, page, alike);
        else if (lane.content?.as === 'line') ({ paper, heads } = drawLine(ctx, g, area, lane.content.rhythm, look, page, alike) ?? { paper, heads });
        else if (lane.content?.as === 'cards') drawCards(ctx, g, area, lane.content.items, look, page, lane.content.lengths);
        drawMarks(ctx, g, area, lane, f, view, now, paper, heads);
        if (paper && lane.content?.as === 'line' && lane.content.plays !== '') drawPlays(ctx, g, area, paper, lane.content.plays, f.sight ?? 0, w);
        ctx.restore();
    });
    if (g.heads > 0) drawHeads(ctx, g, f);
    for (const d of g.dividers) divider(ctx, d.x0, d.y0, d.x1, d.y1, g.marks);
    ctx.restore();
}

/** The lanes' heads, in a video: each lane's colour, the picture of how its part is shown, and its name. */
function drawHeads(ctx: CanvasRenderingContext2D, g: PartsGeometry, f: PartsFrame) {
    const m = g.headSize, room = headNameRoom(g.heads, m);
    ctx.save();
    // The names are one size: smaller than HEAD's where a word of any of them would not fit whole (Boomwhackers), but no
    // smaller than its least.
    ctx.font = `700 ${HEAD.font * m}px ${FONT}`;
    const longest = Math.max(0, ...f.lanes.flatMap((lane) => lane.name.split(/\s+/)).map((word) => ctx.measureText(word).width));
    ctx.font = `700 ${Math.max(HEAD.least, HEAD.font * Math.min(1, room / Math.max(longest, 1))) * m}px ${FONT}`;
    // Every head has as many lines for its name as the longest of them takes, so the pictures are one size.
    const names = f.lanes.map((lane, i) => wrap(ctx, lane.name, room, headLinesMost(g.areas[i].rect.height, m)));
    const lines = Math.max(1, ...names.map((said) => said.length));
    f.lanes.forEach((lane, i) => {
        const at = headIn(g.areas[i].rect, g.heads, m, lines), { picture, logo, sign } = lane.head;
        ctx.save();
        clipTo(ctx, at.rect);
        ctx.fillStyle = washOf(f.background, lane.hue);
        ctx.fillRect(at.rect.x, at.rect.y, at.rect.width, at.rect.height);
        ctx.fillStyle = lane.hue;
        ctx.fillRect(at.edge.x, at.edge.y, at.edge.width, at.edge.height);
        if (picture && logo) drawLogo(ctx, picture, at.picture.x + at.picture.width / 2, at.picture.y + at.picture.height / 2, at.picture.width / 2, 0);
        else if (picture) drawCard(ctx, at.picture, '', { card: () => picture }, { now: false, opacity: 1, tied: false, hides: null, maskAs: '', badge: 0 }, g.k);
        if (sign) drawSign(ctx, at.picture, sign, m);
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        // A name of fewer lines than the longest stands in the middle of the room for them.
        names[i].forEach((said, n) => ctx.fillText(said, at.name.x, at.name.y + (n + (lines - names[i].length) / 2) * HEAD.line * m));
        ctx.restore();
    });
    ctx.restore();
}

/** A small picture on a tile of its own, as the page has one in a lane's head, over the top corner of the head's picture at `on`. */
function drawSign(ctx: CanvasRenderingContext2D, on: Rect, sign: Picture, m: number) {
    const side = Math.min(HEAD.sign * m, on.width * 0.55), x = on.x + on.width - side * 0.85, y = on.y - side * 0.15, pad = side * 0.1;
    ctx.beginPath();
    ctx.roundRect(x, y, side, side, side * 0.28);
    ctx.fillStyle = HEAD.signGround;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.75 * m;
    ctx.stroke();
    ctx.drawImage(sign.image, x + pad, y + pad, side - 2 * pad, side - 2 * pad);
}

/**
 * A part's name and picture over its own lines, in a video of that part alone: across the frame in `r`, as its lane's
 * head is beside the others (drawHeads). The lane's colour runs down the frame's edge as far as `foot`.
 */
export function drawHeading(ctx: CanvasRenderingContext2D, r: Rect, foot: number, lane: Pick<PartsLane, 'name' | 'hue' | 'head'>, background: string): void {
    const pad = r.height / 10, edge = r.height / 8, side = r.height - 2 * pad, x = r.x + edge + 1.5 * pad, words = x + side + 2 * pad;
    const { picture, logo } = lane.head;
    ctx.save();
    ctx.fillStyle = washOf(background, lane.hue);
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.fillStyle = lane.hue;
    ctx.fillRect(r.x, r.y, edge, foot - r.y);
    if (picture && logo) drawLogo(ctx, picture, x + side / 2, r.y + r.height / 2, side / 2, 0);
    else if (picture) drawCard(ctx, { x, y: r.y + pad, width: side, height: side }, '', { card: () => picture }, { now: false, opacity: 1, tied: false, hides: null, maskAs: '', badge: 0 }, r.height / 80);
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${r.height / 2}px ${FONT}`;
    ctx.fillText(wrap(ctx, lane.name, r.x + r.width - words - 2 * pad, 1)[0] ?? '', words, r.y + r.height / 2);
    ctx.restore();
}

/** The beats a frame shows of a piece: its line starts on beat `first`, the piece ends on beat `end`, and the frame is `w` wide. */
interface View { readonly first: number; readonly end: number; readonly w: number }

/**
 * Where beat `beat` of the piece begins across the frame: the lanes' left edge, which is the frame's or the end of the
 * heads in it, for a beat at or before the line's first; the frame's right edge for one after the line's last; and
 * otherwise the middle of the gap before the beat's column.
 */
function edgeOf(g: PartsGeometry, area: LanePlace, view: View, beat: number): number {
    const local = beat - view.first;
    if (local <= 0) return g.heads;
    if (local >= g.layout.perLine) return view.w;
    return boundaryOf(g, area, local);
}

/** A lane's ground: its colour where its part plays or rests, muted with fine lines where it waits, dimmed where it has finished. */
function drawGround(ctx: CanvasRenderingContext2D, g: PartsGeometry, area: LanePlace, lane: PartsLane, background: string, view: View) {
    const { y, height } = area.rect;
    const k = g.k, x0 = g.heads;
    const from = edgeOf(g, area, view, lane.from), to = edgeOf(g, area, view, lane.to);
    // The piece ends where its last beat does; a line with room after it (the last page of a video) is the background there.
    const end = view.end - view.first >= g.layout.perLine ? view.w : edgeOf(g, area, view, view.end);
    const active = washOf(background, lane.hue);
    ctx.save();
    clipTo(ctx, area.rect);
    if (from > x0) {
        ctx.fillStyle = washOf(background, STATES.grey, STATES.waiting);
        ctx.fillRect(x0, y, from - x0, height);
        // Fine lines across it, down to the right: a ground that is plainly not music.
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, y, from - x0, height);
        ctx.clip();
        ctx.strokeStyle = INK;
        ctx.globalAlpha = STATES.hatch.alpha;
        ctx.lineWidth = STATES.hatch.width * k;
        const step = STATES.hatch.step * k;
        ctx.beginPath();
        for (let x = x0 - height; x < from; x += step) { ctx.moveTo(x, y); ctx.lineTo(x + height, y + height); }
        ctx.stroke();
        ctx.restore();
    }
    if (to > from) { ctx.fillStyle = active; ctx.fillRect(from, y, to - from, height); }
    if (end > to) { ctx.fillStyle = washOf(background, STATES.grey, STATES.finished); ctx.fillRect(to, y, end - to, height); }
    ctx.restore();
}

/** The ruler: each beat's number over its column, each bar named over its first beat, and the beat now picked out. */
function drawRuler(ctx: CanvasRenderingContext2D, g: PartsGeometry, view: View, now: number) {
    const k = g.marks, area = g.areas[0];
    const { perLine } = g.layout;
    const shown = Math.min(perLine, view.end - view.first);
    ctx.save();
    ctx.fillStyle = RULER.ground;
    ctx.fillRect(0, 0, view.w, g.ruler);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const time = g.time;
    // Bars are named on the upper half and beats numbered on the lower; with no bars the beats have the middle.
    const beatY = time === null ? g.ruler / 2 : g.ruler * 0.7;
    for (let i = 0; i < shown; i++) {
        const beat = view.first + i;
        const c = columnOf(g, area, i);
        const mid = c.x + c.width / 2;
        if (beat === now) {
            const half = Math.min(c.width / 2, 11 * k);
            ctx.fillStyle = RULER.head;
            ctx.beginPath();
            ctx.roundRect(mid - half, beatY - 8 * k, 2 * half, 16 * k, 5 * k);
            ctx.fill();
        }
        ctx.fillStyle = INK;
        ctx.globalAlpha = beat === now ? 1 : RULER.alpha;
        ctx.font = `700 ${RULER.beat * k}px ${FONT}`;
        ctx.fillText(String(beat + 1), mid, beatY);
        if (time !== null && beat % time === 0) {
            ctx.globalAlpha = RULER.alpha;
            ctx.textAlign = 'left';
            ctx.font = `700 ${RULER.bar * k}px ${FONT}`;
            ctx.fillText(`Bar ${beat / time + 1}`, c.x, g.ruler * 0.27);
            ctx.textAlign = 'center';
        }
        ctx.globalAlpha = 1;
    }
    ctx.restore();
}

/**
 * What runs down every lane, from the top of the first to the foot of the last: the playhead on the beat now, a line at
 * each bar line, and a double line where the piece ends. They are under the lanes' music, and a stave's paper lies over
 * them: its own bar lines stand where these do, and the playhead, and the end of a piece with no bars, are drawn over it
 * again where they need to be (drawMarks).
 */
function drawThrough(ctx: CanvasRenderingContext2D, g: PartsGeometry, view: View, now: number) {
    // They belong to the frame and to no one lane: as wide however many lanes there are.
    const k = g.marks, area = g.areas[0];
    const { perLine } = g.layout;
    // The lanes' own top: under a timeline's ruler, and wherever the lanes begin on a page of a video, which has none.
    const top = g.span.top, bottom = g.span.bottom;
    const shown = Math.min(perLine, view.end - view.first);
    ctx.save();
    if (now >= view.first && now < view.first + shown) {
        const x0 = boundaryOf(g, area, now - view.first), x1 = boundaryOf(g, area, now - view.first + 1);
        ctx.fillStyle = RULER.playhead;
        ctx.fillRect(x0, top, x1 - x0, bottom - top);
        if (inVideo(g)) lightSides(ctx, g, x0, x1, top, bottom);
    }
    ctx.strokeStyle = INK;
    const lineAt = (i: number) => {
        const x = boundaryOf(g, area, i);
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
        ctx.stroke();
    };
    // Under a ruler, a faint line between every two beats, so a beat is one column from its number down to the last lane.
    if (g.ruler > 0) {
        ctx.globalAlpha = RULER.beatLineAlpha;
        ctx.lineWidth = RULER.beatLine * k;
        for (let i = 1; i < shown; i++) if (g.time === null || (view.first + i) % g.time !== 0) lineAt(i);
    }
    // A stronger line at each bar line.
    if (g.time !== null) {
        ctx.globalAlpha = RULER.lineAlpha;
        ctx.lineWidth = RULER.line * k;
        for (let i = g.time; i < shown; i += g.time) lineAt(i);
    }
    // Where the piece ends, where that is on this line.
    if (view.end - view.first <= perLine) endLine(ctx, k, boundaryOf(g, area, view.end - view.first), top, bottom);
    ctx.restore();
}

/** The dark lines down the two sides of the playhead, in a video: inside its column. */
function lightSides(ctx: CanvasRenderingContext2D, g: PartsGeometry, x0: number, x1: number, top: number, bottom: number) {
    const wide = RULER.sides * g.marks;
    ctx.fillStyle = INK;
    ctx.fillRect(x0, top, wide, bottom - top);
    ctx.fillRect(x1 - wide, top, wide, bottom - top);
}

/** The double line where the piece ends: a thin one at `x` and a thick one after it. */
function endLine(ctx: CanvasRenderingContext2D, k: number, x: number, top: number, bottom: number) {
    const E = RULER.end;
    ctx.strokeStyle = INK;
    ctx.globalAlpha = E.alpha;
    for (const [at, width] of [[x, E.thin], [x + (E.gap + E.thick / 2) * k, E.thick]] as const) {
        ctx.lineWidth = width * k;
        ctx.beginPath();
        ctx.moveTo(at, top);
        ctx.lineTo(at, bottom);
        ctx.stroke();
    }
}

/**
 * The marks of a lane's states, over its music: a veil over a stave's paper where its part is waiting and where it has
 * finished, the playhead over that paper, the piece's end where no bar line of its own is there, the count of the beats
 * before it comes in, the mark on the beat it comes in on, and a line where each further time through begins. `paper` is
 * the paper the lane's stave drew, if it drew one, and `heads` the notes of a rhythm on a line.
 */
function drawMarks(ctx: CanvasRenderingContext2D, g: PartsGeometry, area: LanePlace, lane: PartsLane, { background, printed = false }: PartsFrame, view: View, now: number, paper: Rect | null = null, heads: readonly SceneHead[] = []) {
    // The marks that are read across a room, a count, a flag, which time through, are the frame's size (`m`), and what
    // lies in the lane is the lane's.
    const k = g.k, m = g.marks, film = inVideo(g);
    const { perLine } = g.layout;
    const { y, height } = area.rect;
    const last = view.first + perLine;
    // A mark stands on a beat of this line, in the gap before the beat's column. On the line's first beat that is the
    // first column's own edge, not the frame's: a part that comes in, or starts again, where a video turns its page is
    // marked on the page it does so on.
    const onLine = (beat: number) => beat >= view.first && beat < last;
    const markAt = (beat: number) => (beat === view.first ? boundaryOf(g, area, 0) : edgeOf(g, area, view, beat));
    ctx.save();
    if (paper) {
        // A stave's paper is white under its notes, and lies over the lane's ground and over the playhead. So what the
        // ground says is said again on the paper, inside the paper's own round corners: where the part is waiting it is
        // veiled as its ground is, and where it has finished it is dimmed as its ground is; and where either is so on the
        // beat now, when the stave lights no box of its own, the playhead is drawn over it.
        const right = paper.x + paper.width;
        const stretch = (from: number, to: number) => { const l = Math.max(from, paper.x), r = Math.min(to, right); if (r > l) ctx.fillRect(l, paper.y, r - l, paper.height); };
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(paper.x, paper.y, paper.width, paper.height, 8 * k);
        ctx.clip();
        if (lane.from > view.first) {
            ctx.fillStyle = washOf(background, STATES.grey, STATES.waiting);
            ctx.globalAlpha = STATES.veil;
            stretch(paper.x, edgeOf(g, area, view, lane.from));
        }
        // (Only where the paper goes on past the part: a part that finished at a bar's end has no paper after it.)
        if (lane.to < Math.min(last, lane.beats)) {
            ctx.fillStyle = washOf(background, STATES.grey, STATES.finished);
            ctx.globalAlpha = STATES.veilFinished;
            stretch(lane.to <= view.first ? paper.x : edgeOf(g, area, view, lane.to), right);
        }
        ctx.globalAlpha = 1;
        if (onLine(now) && (now < lane.from || now >= lane.to)) {
            const l = boundaryOf(g, area, now - view.first), r = boundaryOf(g, area, now - view.first + 1);
            ctx.fillStyle = RULER.playhead;
            stretch(l, r);
            if (film) lightSides(ctx, g, l, r, paper.y, paper.y + paper.height);
        }
        // Music in bars ends with a bar line of its own; with none, nothing on the paper says that the piece ends there. (On a
        // printed page it is said either way.)
        if ((g.time === null || printed) && view.end <= last && lane.beats >= view.end) endLine(ctx, m, boundaryOf(g, area, view.end - view.first), paper.y, paper.y + paper.height);
        ctx.restore();
    }
    if (lane.from > view.first) {
        // Every beat it waits through, with its number as its bar is counted (countOn). The number on the beat now is
        // the strong one.
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${Math.min(STATES.count.size * m, height / 2)}px ${FONT}`;
        for (let beat = view.first; beat < Math.min(lane.from, last); beat++) {
            const count = countOn(beat, lane.from, g.time);
            if (count === null) continue;
            const c = columnOf(g, area, beat - view.first);
            ctx.globalAlpha = beat === now ? STATES.count.now : STATES.count.other;
            ctx.fillText(String(count), c.x + c.width / 2, y + height / 2);
        }
        ctx.globalAlpha = 1;
    }
    // The beat it comes in on: a line down the lane with a flag at its head, in the lane's own colour made strong. In a
    // video that turns its page on that beat, it stands at the end of the page before as well, its flag turned back into
    // the lane: the group sees that it is next to come in.
    const flagAt = (x: number, way: 1 | -1) => {
        const flag = STATES.entry.flag * m * way, wide = STATES.entry.width * m;
        ctx.fillStyle = strongOf(lane.hue);
        ctx.fillRect(x - wide / 2, y + 4 * k, wide, height - 8 * k);
        ctx.beginPath();
        ctx.moveTo(x, y + 4 * k);
        ctx.lineTo(x + flag, y + 4 * k + Math.abs(flag) / 2);
        ctx.lineTo(x, y + 4 * k + Math.abs(flag));
        ctx.closePath();
        ctx.fill();
    };
    if (lane.from > 0 && onLine(lane.from)) flagAt(markAt(lane.from), 1);
    else if (film && lane.from === last) flagAt(boundaryOf(g, area, perLine), -1);
    // Where it starts again: a thick line and a thin one, as a repeat is marked, and which time through begins there.
    lane.repeats.forEach((beat, i) => {
        if (!onLine(beat)) return;
        const x = markAt(beat);
        const R = STATES.repeat;
        ctx.fillStyle = INK;
        ctx.globalAlpha = R.alpha;
        ctx.fillRect(x - (R.thick * k) / 2, y + 6 * k, R.thick * k, height - 12 * k);
        // In a narrow column a line's first head begins so soon after the beat's edge that the thin line would run through it:
        // the thick one and the words say it alone there.
        const thin = x + (R.thick / 2 + R.gap) * k, head = heads.find((h) => h.at === beat);
        if (!head || thin + R.thin * k < area.origin.x + (head.x - NOTE.head.rx * S * (head.size ?? 1)) * g.scale) ctx.fillRect(thin, y + 6 * k, R.thin * k, height - 12 * k);
        ctx.globalAlpha = 1;
        // The words, on a dark ground of their own. On a printed page, which is held in a hand and may have low lanes, they are
        // as large as the bars' names over them.
        const words = ordinal(i + 2), u = printed ? (m * RULER.bar) / R.font : m;
        ctx.font = `700 ${R.font * u}px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const wide = ctx.measureText(words).width + 8 * u, tall = 13 * u;
        // Beside the line on the page. In a video and in print, where the words are larger beside the cards, on the line itself:
        // beside it they would lie over the corner of a card. In print it is at the lane's top, and the cards under it leave it
        // that room (TIMES_ROOM).
        const px = film || printed ? Math.max(g.heads + 2 * m, x - wide / 2) : x + (R.thick / 2 + R.gap + R.thin + 3) * k, py = y + (printed ? m : 5 * k);
        ctx.beginPath();
        ctx.roundRect(px, py, wide, tall, tall / 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(words, px + 4 * u, py + tall / 2);
    });
    ctx.restore();
}

// ---- Labels, lines between, the about square ----

/** The label of a tune's lane: its section's logo and name, on a dark pill. */
function drawLabel(ctx: CanvasRenderingContext2D, l: Label, name: string, icon: Picture | undefined, k: number) {
    ctx.save();
    // The name at its font, smaller where it would not fit the room the label has.
    ctx.font = `700 ${l.font}px ${FONT}`;
    const wide = ctx.measureText(name).width;
    if (wide > l.text.width) ctx.font = `700 ${l.font * (l.text.width / wide)}px ${FONT}`;
    // Measured from the line the letters stand on, for the name's height as well as its width.
    ctx.textBaseline = 'alphabetic';
    const metrics = ctx.measureText(name);
    const width = labelWidth(l, metrics.width, k);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(l.rect.x, l.rect.y, width, l.rect.height, l.rect.height / 2);
    ctx.fill();
    drawLogo(ctx, icon, l.icon.cx, l.icon.cy, l.icon.size / 2, k);
    // The name's letters, from the top of the tallest to the line they stand on, centred on the pill's middle; a tail below
    // the line, as Rhythm's y, hangs as in print. Measured in the font drawn, so it holds at every size.
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(name, l.text.x, l.text.y + metrics.actualBoundingBoxAscent / 2);
    ctx.restore();
}

/** A section's logo in a white circle of radius `r`, `edge` of which is left white around it; the circle alone while it loads. */
function drawLogo(ctx: CanvasRenderingContext2D, logo: Picture | undefined, cx: number, cy: number, r: number, edge: number) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    if (!logo || logo.width <= 0 || logo.height <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - edge, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Larger than its circle by the picture's dark frame each way, so the circle cuts the frame off (ICON_FRAME).
    const side = (2 * r - 2 * edge) / (1 - 2 * ICON_FRAME);
    ctx.drawImage(logo.image, cx - side / 2, cy - side / 2, side, side);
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
    ctx.fillText([f.about.time, f.about.key].filter(Boolean).join('  ·  '), cx, titleTop + (lines.length - 1) * lh + 32 * k);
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
        // A letter at a time, with the accents after it: some (a picture of a note among them) are two units long.
        while (cut.length > 1 && !fits(cut)) cut = cut.replace(/\P{M}?\p{M}*$/u, '');
        return `${cut.trimEnd()}…`;
    });
}

