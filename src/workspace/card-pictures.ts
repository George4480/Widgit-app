// The pictures a board's cards are, and which card a picture is.
//
// A tile of a board is a picture and nothing more: neither the page's own tiles nor a saved file says which card one is.
// Each picture this page draws for a card is noted here by its data URL, which undo, saving and opening all keep as it is,
// so a tile is known as a card by its picture.
//
// A picture of the teacher's own is told by that address too: it is never a JPEG there (isOwn), as every card is.
//
// A board opened from a file can have cards this page has not drawn. How long a card is held is drawn on it in the browser
// the board was made in, and no two browsers write quite the same file; and a card can have had another picture when the
// board was made. They are known by how they look (learnByLook): the picture is drawn small and put beside each of the
// set's cards, drawn as small. One that looks like none of them is a card of another page. A length that cannot be read is
// not guessed at: the page says so.

import { drawNoteBadge } from '../teach/note-badge';
import { RESOURCE_SETS, type ResourceSet } from '../teach/resource-sets';
import { CARD_FILES, EARLIER_PICTURES } from './card-art';

/** What a picture on a board is. */
export interface CardPicture {
    readonly card: string;
    /** How many beats it is held, where its length is drawn on it. */
    readonly beats?: number;
    /** Without its word, or its rhythm syllables (ResourceSet.bare). */
    readonly bare: boolean;
    /** Its length is drawn as a note, as it is in a video, and not in words ("2 beats"), as it is on the board. */
    readonly note?: boolean;
}

/** A blob as a data URL. A picture held that way is saved into undo snapshots as it is; one loaded from a file address would be drawn out and re-encoded each time. */
const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('The picture could not be read.'));
    reader.readAsDataURL(blob);
});

const decoded = (src: string, fault: string) => new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(fault));
    img.src = src;
});

/** The card each picture is that this page has drawn, by the picture's own data URL: how a tile is known as a card after an undo has decoded it again. */
const drawn = new Map<string, CardPicture>();
/** What was found out about other pictures: the card of this page each looks like, or null for one of a size that none of them has. */
const found = new Map<string, CardPicture | null>();

/**
 * Whether a picture is the teacher's own, by its address. One chosen from the device has an address of its own on the page,
 * and is written as a PNG when its board is saved, or made into a video (index.tsx, getBase64Image). Every card is a JPEG,
 * and has been since there were any. So what a teacher has made from a card, or the card's very picture, is theirs.
 */
const isOwn = (src: string): boolean => /^(blob:|data:image\/png)/.test(src);
/** The card a tile's picture is, or undefined for a picture that is no card this page knows. */
export const cardOfPicture = (src: string): CardPicture | undefined => drawn.get(src) ?? found.get(src) ?? undefined;
/** Whether it is known what a picture is, a card or none: one on a board that is still being read may not be, yet. */
export const isKnown = (src: string): boolean => drawn.has(src) || found.has(src) || isOwn(src);

/**
 * How long the pictures asked for may be silent, all of them, before they are given up, in seconds. A request that neither
 * comes nor fails was waited for without end, and "Making your video..." with it. It is counted from the last that came of
 * any of them, so a slow line has all the time it needs, and in seconds that the page was awake.
 */
const SILENT = 15;
/**
 * For how many seconds after that nothing more is asked for. A board may be put beside the cards of several sets, one set
 * after another: once the line has gone quiet they are all refused together, and not after as long again for each.
 */
const GIVEN_UP = 5;
const askedFor = new Set<AbortController>();
let silence = 0;
let clock: ReturnType<typeof setInterval> | undefined;
function stopCounting(): void {
    clearInterval(clock);
    clock = undefined;
    silence = 0;
}
function count(): void {
    if (++silence >= SILENT) for (const one of askedFor) one.abort();
    if (silence >= SILENT + GIVEN_UP) stopCounting();
}

/** The picture at an address, as a data URL; undefined where it is refused, or given up. */
async function fetched(url: string): Promise<string | undefined> {
    if (silence >= SILENT) return undefined;
    const mine = new AbortController();
    askedFor.add(mine);
    clock ??= setInterval(count, 1000);
    try {
        silence = 0;
        const response = await fetch(url, { signal: mine.signal });
        if (!response.ok) return undefined;
        const parts: BlobPart[] = [], reader = response.body!.getReader();
        for (;;) {
            silence = 0;
            const { done, value } = await reader.read();
            if (done) return await asDataUrl(new Blob(parts, { type: response.headers.get('content-type') ?? '' }));
            parts.push(value);
        }
    } catch {
        return undefined;
    } finally {
        askedFor.delete(mine);
        if (askedFor.size === 0 && silence < SILENT) stopCounting();
    }
}

/**
 * The app's bold letters, which a held card's length is written in. A page starts them itself, and they may still be on
 * their way: a length drawn before they are there is in other letters, and is not the one on the board. Given up as a
 * picture is; where a network keeps them out, a length is read in the letters there are. Whether they are there.
 *
 * They are asked for once for the page, whatever is read by them: boards chosen together wait for them together, and not one
 * after another for as long again. Where they did not come they are asked for afresh, but not by what was waiting with them.
 */
const LETTERS = '700 16px Andika';
let lettersAsked: Promise<boolean> | undefined;
/** `then`, once the page has been awake for `n` seconds more: counted as the pictures' silence is. Gives the way to call it off. */
function afterSeconds(n: number, then: () => void): () => void {
    let gone = 0;
    const tick = setInterval(() => { if (++gone >= n) { clearInterval(tick); then(); } }, 1000);
    return () => clearInterval(tick);
}
function letters(): Promise<boolean> {
    lettersAsked ??= new Promise<boolean>((give) => {
        const stop = afterSeconds(SILENT, () => give(false));
        void document.fonts.load(LETTERS).then(() => document.fonts.check(LETTERS), () => false).then((there) => { stop(); give(there); });
    }).then((there) => {
        if (!there) afterSeconds(GIVEN_UP, () => { lettersAsked = undefined; });
        return there;
    });
    return lettersAsked;
}

type Pictures = Map<string, Promise<HTMLImageElement>>;
/** The picture `make` makes, made once: it is made again only where that failed. */
function once(kept: Pictures, key: string, make: () => Promise<HTMLImageElement>): Promise<HTMLImageElement> {
    let p = kept.get(key);
    if (!p) {
        p = make();
        p.catch(() => kept.delete(key));
        kept.set(key, p);
    }
    return p;
}

const loaded: Pictures = new Map();
/** A card's picture, or the one without its word (`bare`, where its set has them). */
export function cardPicture(id: string, bare = false): Promise<HTMLImageElement> {
    const name = bare ? `${id}-bare` : id;
    return once(loaded, name, async () => {
        const file = Object.hasOwn(CARD_FILES, name) ? CARD_FILES[name] : undefined;
        if (!file) throw new Error(`No picture for the card "${name}".`);
        // Refused or never answered, it is said in the app's words, not the browser's ("Failed to fetch").
        const src = await fetched(file.url);
        if (src === undefined) throw new Error('A card\'s picture could not be fetched. Check the connection and try again.');
        drawn.set(src, { card: id, bare });
        return decoded(src, `The picture for "${name}" could not be read.`);
    });
}

/** The side of every card's picture, in pixels: of those there are now, and of all there have been. */
const CARD = 1024;
/** Where a held card's length is drawn: how far in from its corner, how large its words are and how large its note is, for a card 1 wide. */
const LENGTH = { in: 0.115, words: 0.085, note: 0.2 } as const;
/**
 * How far under the middle of its label the words' line is, for letters 1 high. It is a number, and not left to the
 * browser: "in the middle" is higher in one than in another, and the same card would be another picture in each. It is
 * where Chrome and Firefox have it; until 29 December 2026 the words were LOWER in Safari, for a card 1 wide.
 */
const LINE = 0.2875, LOWER = 0.0133;
/** The colours of the label those words are on, and of the words: red, green and blue. */
const LABEL = [27, 23, 64], WORDS = [255, 255, 255];
/** Whether that corner is the top right, as it is on a stave card (its clef is on the left, its word at the bottom), or the top left. */
const atRight = (id: string) => RESOURCE_SETS.find((s) => s.cards.some((c) => c.id === id))?.badge === 'top-right';

/**
 * Draws a held card's length on it, in the corner its set's pictures leave free (`right`: atRight): "2 beats" (`lower`, as
 * Safari wrote it), or (`note`) the note that long. Answers where on the card that is, in pixels.
 */
function drawLength(ctx: CanvasRenderingContext2D, right: boolean, beats: number, note: boolean, side: number, lower = false): Part {
    const size = side * LENGTH.words, y = side * LENGTH.in;
    const across = (w: number) => (right ? side * (1 - LENGTH.in) - w : side * LENGTH.in);
    if (note) {
        const w = side * LENGTH.note, x = across(w);
        drawNoteBadge(ctx, beats, x, y, w, w);
        return { x, y, w, h: w };
    }
    const words = beats === 1 ? '1 beat' : `${beats} beats`;
    ctx.font = `700 ${size}px Andika, sans-serif`;
    const padX = size * 0.55, padY = size * 0.35;
    const w = ctx.measureText(words).width + padX * 2, h = size + padY * 2, x = across(w);
    ctx.fillStyle = `rgb(${LABEL})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = `rgb(${WORDS})`;
    ctx.fillText(words, x + padX, y + h / 2 + size * LINE + (lower ? side * LOWER : 0));
    return { x, y, w, h };
}

/** A Pitch card held for some beats: the card with a label ("2 beats") in its top-left corner, so the length shows on the board and in the video, and so the picture itself says how long the note lasts (it survives undo, save and open). With `note` (what the video is made with) the length is the note itself in place of the words. */
const held: Pictures = new Map();
export function heldPicture(id: string, beats: number, bare = false, note = false): Promise<HTMLImageElement> {
    return once(held, `${id}:${beats}:${bare}:${note}`, async () => {
        const base = await cardPicture(id, bare), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
        canvas.width = canvas.height = CARD;
        ctx.drawImage(base, 0, 0, CARD, CARD);
        drawLength(ctx, atRight(id), beats, note, CARD);
        const src = canvas.toDataURL('image/jpeg', 0.92);
        drawn.set(src, { card: id, beats, bare, note });
        return decoded(src, `The picture for "${id}" could not be read.`);
    });
}

/** How many points across and down a card is made small to, to be put beside another. */
const LOOK = 128;
/** The side of the squares two of them are compared in, in those points: a thin pencil line fills a good part of one. */
const SQUARE = 2;
/**
 * How far a picture may be from a card's, in the square where they are furthest apart (the mean difference of a colour, 0
 * to 255), and still be that card. Measured in Chromium, on every card: written again as another file, down to a JPEG of
 * 40%, a card is at most 5 from itself; a fruit card as it was until 29 December 2026 is at most 9 from the small copy kept
 * of it; and no two cards are nearer than 94. So it is well away from both, for the browsers that were not measured.
 */
const SAME = 40;
/**
 * How far apart, in the corner a length is drawn in, a picture may be from the length it is taken for (the mean of the
 * whole corner). In the app's own letters the right length is under 2 away, as Safari wrote them too. In ten other fonts (a
 * card's length is in the browser's own where a network keeps the app's out) the nearest is 7 and more, and often wrong.
 */
const SURE = 5;
/** How long a card can be held (the lengths #make-beats offers), and the lengths a card could say that no card here has: one that is nearest to those is not taken for its next. */
const LENGTHS = [1, 2, 3, 4], NO_LENGTHS = [5, 6, 7, 8, 9];

/** A box: of a picture, in its pixels, or of a picture made small, in its points. */
interface Part { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** How a part of a picture looks small: the red, green and blue of each of its points, row by row. */
interface Look extends Part { readonly colours: Uint8ClampedArray }
const WHOLE: Part = { x: 0, y: 0, w: LOOK, h: LOOK };
/** Where a look has the red of a point of the whole picture. */
const at = (look: Look, x: number, y: number) => ((y - look.y) * look.w + x - look.x) * 3;
const inPart = (part: Part | undefined, x: number, y: number) => !!part && x >= part.x && x < part.x + part.w && y >= part.y && y < part.y + part.h;

/** Reads how a part of a picture looks small, with what `add` draws on it. */
type Reader = (picture: HTMLImageElement, part?: Part, add?: (ctx: CanvasRenderingContext2D) => void) => Look;
/**
 * Each point is the mean of what it stands for in the picture. That is worked out here and not left to the browser: each
 * makes a picture small in a way of its own, and Firefox may read four points of it for each it draws, however small it
 * draws it. Every picture is drawn as it is, on the one canvas: a tablet's browser has room for few as large as a card.
 */
function reader(): Reader {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CARD;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    return (picture, part = WHOLE, add) => {
        const per = picture.naturalWidth / LOOK, x = part.x * per, y = part.y * per, w = part.w * per, h = part.h * per;
        ctx.drawImage(picture, x, y, w, h, x, y, w, h);
        add?.(ctx);
        const { data } = ctx.getImageData(x, y, w, h), colours = new Uint8ClampedArray(part.w * part.h * 3);
        for (let row = 0, to = 0; row < h; row += per) {
            for (let col = 0; col < w; col += per) {
                for (let colour = 0; colour < 3; colour++, to++) {
                    let sum = 0;
                    for (let down = row; down < row + per; down++) for (let i = (down * w + col) * 4 + colour, end = i + per * 4; i < end; i += 4) sum += data[i];
                    colours[to] = sum / per ** 2;
                }
            }
        }
        return { ...part, colours };
    };
}

/** How far apart two whole pictures are in the square where they are furthest apart, but for a part left out. More than SAME is said as soon as it is found. */
function apart(a: Look, b: Look, but?: Part): number {
    let furthest = 0;
    for (let top = 0; top < LOOK; top += SQUARE) {
        for (let left = 0; left < LOOK; left += SQUARE) {
            let far = 0;
            for (let y = top; y < top + SQUARE; y++) {
                for (let x = left; x < left + SQUARE; x++) {
                    if (inPart(but, x, y)) continue;
                    for (let i = at(a, x, y), end = i + 3; i < end; i++) far += Math.abs(a.colours[i] - b.colours[i]);
                }
            }
            furthest = Math.max(furthest, far / (SQUARE ** 2 * 3));
            if (furthest > SAME) return furthest;
        }
    }
    return furthest;
}

/** How far apart two pictures are all over a part that both looks have. */
function apartIn({ x, y, w, h }: Part, a: Look, b: Look): number {
    let sum = 0;
    for (let row = y; row < y + h; row++) {
        for (let i = at(a, x, row), j = at(b, x, row), end = i + w * 3; i < end; i++, j++) sum += Math.abs(a.colours[i] - b.colours[j]);
    }
    return sum / (w * h * 3);
}

/** The corner of a held card its length is drawn in: room for the longest words, and for a note, and two points around for a JPEG's colours, which run over an edge. */
function cornerOf(right: boolean): Part {
    const from = Math.floor(LOOK * LENGTH.in) - 2, w = Math.ceil(LOOK * 0.45) + 4;
    return { x: right ? LOOK - from - w : from, y: from, w, h: Math.ceil(LOOK * (LENGTH.in + LENGTH.note)) + 2 - from };
}

/** A held card's corner as it looks with a length written in it. */
interface Length { readonly beats: number; readonly note: boolean; readonly look: Look }
/** A card of a set as it can be on a board, but for its length. */
interface Known {
    readonly is: CardPicture;
    readonly look: Look;
    /** How its corner looks with each length in it: drawn when it is first asked. */
    lengths(): readonly Length[];
}

function knownAs(is: CardPicture, picture: HTMLImageElement, read: Reader): Known {
    const right = atRight(is.card);
    const withLength = (beats: number, note: boolean, lower = false): Length => (
        { beats, note, look: read(picture, cornerOf(right), (ctx) => drawLength(ctx, right, beats, note, CARD, lower)) });
    let lengths: Length[] | undefined;
    return {
        is, look: read(picture),
        lengths: () => lengths ??= [
            ...[...LENGTHS, ...NO_LENGTHS].flatMap((beats) => [withLength(beats, false), withLength(beats, false, true)]),
            ...LENGTHS.map((beats) => withLength(beats, true)),
        ],
    };
}

/**
 * Which of a set's cards a picture is, by its look; undefined for none of them, and 'unread' for a card whose length cannot
 * be read. A held card is known by all but the corner its length is written in, and then the length by that corner.
 */
function seenAs(look: Look, cards: readonly Known[], held: boolean): CardPicture | 'unread' | undefined {
    let near: Known | undefined, least = Infinity;
    for (const card of cards) {
        const far = apart(look, card.look, held ? cornerOf(atRight(card.is.card)) : undefined);
        if (far <= SAME && far < least) { near = card; least = far; }
    }
    if (!near || !held) return near?.is;
    const corner = cornerOf(atRight(near.is.card));
    const [length] = near.lengths().map((l) => ({ ...l, far: apartIn(corner, look, l.look) })).sort((a, b) => a.far - b.far);
    return length.far <= SURE && LENGTHS.includes(length.beats) ? { ...near.is, beats: length.beats, note: length.note } : 'unread';
}

const earlier: Pictures = new Map();
/** The picture a card had before the one it has now, small; undefined for a card that has had one only. */
const earlierPicture = (id: string): Promise<HTMLImageElement> | undefined => (Object.hasOwn(EARLIER_PICTURES, id) ? once(earlier, id, async () => {
    const src = await fetched(EARLIER_PICTURES[id]), fault = `The earlier picture for "${id}" could not be read.`;
    if (src === undefined) throw new Error(fault);
    return decoded(src, fault);
}) : undefined);

/**
 * Every picture a card of the set can have on a board, in the order they are asked: as the page shows them now; as they
 * were before, which are small, and are all that most boards saved before need; and the other way (with its word or without).
 */
const picturesOf = (set: ResourceSet, bare: boolean): (() => { is: CardPicture; picture: Promise<HTMLImageElement> }[])[] => {
    const now = (way: boolean) => () => set.cards.map(({ id }) => ({ is: { card: id, bare: way }, picture: cardPicture(id, way) }));
    const before = () => set.cards.flatMap(({ id }) => {
        const picture = earlierPicture(id);
        return picture ? [{ is: { card: id, bare: false }, picture }] : [];
    });
    return set.bare ? [now(bare), before, now(!bare)] : [now(false), before];
};

/** Fetch the pictures of the set's cards that the page does not show, so that a board can be read with the connection gone. */
export function fetchOthers(set: ResourceSet, bare: boolean): void {
    for (const group of picturesOf(set, bare).slice(1)) for (const { picture } of group()) picture.catch(() => undefined);
}

/** The colour of the frame round every card of a set (red, green and blue), and where a card made small has it, clear of the length written on it. */
const FRAMES: Readonly<Record<ResourceSet['id'], readonly number[]>> = {
    rhythm: [212, 203, 253], syllables: [212, 203, 253], pitch: [255, 206, 166], handsigns: [255, 206, 166], notation: [206, 230, 254], pitches: [212, 240, 225],
};
const FRAME: Part = { x: LOOK / 2, y: 2, w: 1, h: 1 };
/**
 * The sets of cards, for a board that does not say which it is made of: first the one that has a picture of it, where that
 * is known, and otherwise those whose frame is most like that of the first that can be a card. It is only where to begin
 * (learnByLook): a set that is none of the board's costs the time to fetch its pictures.
 */
export async function likelySets(pictures: readonly string[]): Promise<readonly ResourceSet[]> {
    const known = pictures.map(cardOfPicture).find((is) => is !== undefined);
    let far = (set: ResourceSet): number => (set.cards.some((c) => c.id === known?.card) ? 0 : 1);
    for (const src of known ? [] : pictures) {
        const picture = isKnown(src) ? undefined : await decoded(src, '').catch(() => undefined);
        if (picture?.naturalWidth !== CARD || picture.naturalHeight !== CARD) continue;
        const { colours } = reader()(picture, FRAME);
        far = (set) => FRAMES[set.id].reduce((sum, colour, i) => sum + Math.abs(colour - colours[i]), 0);
        break;
    }
    return [...RESOURCE_SETS].sort((a, b) => far(a) - far(b));
}

/** The pictures of a board that are none of the page's cards, as far as could be found out: none of them sounds. */
export interface LooksRead {
    /** Those that are a card whose length could not be read. */
    readonly unread: ReadonlySet<string>;
    /** Those that look like none of the cards there were to put them beside, where some of the set's could not be fetched. */
    readonly unsure: ReadonlySet<string>;
    /** Those that are a card of another page. */
    readonly others: ReadonlySet<string>;
    /** Whether the lengths were read in the app's own letters: false where a held set's were, and those had not come. */
    readonly lettered: boolean;
}

/**
 * Lets the page draw, and hear a press, where it has been kept from it for longer than a moment. (By a message to itself:
 * a page out of sight is given a timer only once a second.)
 */
function breather(): () => Promise<void> {
    let since = performance.now();
    return async () => {
        if (performance.now() - since < 12) return;
        const { port1, port2 } = new MessageChannel();
        await new Promise<void>((resolve) => { port1.onmessage = () => { port1.close(); resolve(); }; port2.postMessage(null); });
        since = performance.now();
    };
}

/**
 * Find out which of the set's cards these pictures are, where that is not known: the card each looks like, if it looks like
 * one at all, and how long it is held by what is drawn in its corner. `bare` is the way the page shows its cards now.
 */
export async function learnByLook(set: ResourceSet, pictures: Iterable<string>, bare: boolean): Promise<LooksRead> {
    const breathe = breather(), read = reader(), strange = new Map<string, Look>(), unread = new Set<string>();
    for (const src of new Set(pictures)) {
        if (isKnown(src)) continue;
        try {
            const picture = await decoded(src, 'A picture of the board could not be read.');
            // A picture of another size than every card's is known at once, and nothing is fetched for it.
            if (picture.naturalWidth === CARD && picture.naturalHeight === CARD) strange.set(src, read(picture)); else found.set(src, null);
        } catch { /* the page has said so already, as the file opened */ }
        await breathe();
    }
    let missing = false;
    const lettersFor = set.timing === 'held' && strange.size > 0 ? letters() : undefined;
    for (const group of picturesOf(set, bare)) {
        if (strange.size === 0) break;
        const cards: Known[] = [], asked = group();
        await lettersFor;
        for (const { is, picture } of asked) {
            try { cards.push(knownAs(is, await picture, read)); } catch { missing = true; }
            await breathe();
        }
        for (const [src, look] of strange) {
            const is = seenAs(look, cards, set.timing === 'held');
            if (is !== undefined) strange.delete(src);
            if (is === 'unread') unread.add(src); else if (is) found.set(src, is);
            await breathe();
        }
    }
    const left = new Set(strange.keys()), none = new Set<string>(), lettered = (await lettersFor) ?? true;
    return missing ? { unread, unsure: left, others: none, lettered } : { unread, unsure: none, others: left, lettered };
}
