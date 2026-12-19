// Making a board of your own from an area's cards (Rhythm's and Pitch's).
//
// There is one production line and every area uses it; what differs is only the material it draws on. This file is
// the part that is about that material: it offers an area's cards as a tray along the bottom of the Define view, a
// click on a card drops it into the next empty slot of the page's grid, and, because each card says how long it
// lasts (a Rhythm card one beat; a Pitch card, a note, as many beats as the teacher chose when placing it, which the
// tile shows), the timing comes from a tempo (and, for Rhythm, a choice of percussion) instead of from tapping along to a song: "Make my
// video" times the cards in reading order (src/teach/compile-board.ts) and opens the result, with its two tracks,
// through the same door a saved project goes in by. It does not know the page beyond the `door` it is lent.
//
// It is a separate file on purpose: the page imports it only on a version's address (/resource-creator-<area>/), so See Song is no
// bigger for a teacher who never makes a board this way.

import { BOARD_GRID, gridCells, nextFreeSlot } from '../geometry/grid-slots';
import type { BoardResource } from '../project/resources';
import type { ClearedMark } from '../project/marks';
import type { Box } from '../geometry/keep-shape';
import { KEYS, isKey, keyName, scalePointOf, type PitchEvent } from '../music/pitch';
import { RHYTHM_LIMITS, shapeOf, type RhythmEvent } from '../music/rhythm';
import { BoardError, compileBoard, readingOrder, type BoardMarks, type BoardPage } from '../teach/compile-board';
import { DEFAULT_INSTRUMENT, INSTRUMENTS } from '../teach/instruments';
import { DEFAULT_PITCH_SOUND, PITCH_SOUNDS } from '../teach/pitch-sounds';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES, CARD_PITCHES, RESOURCE_SETS, resourceSetFor, type ResourceSet } from '../teach/resource-sets';
import { CARD_FILES } from './card-art';
import { openMade, type SetDoor, type SetOpenResult } from './open-made';

/** What the page lends: the parts of itself a board being made has to go through. */
export interface MakeDoor {
    /** Start the project: one blank page on the Define view. */
    start(): Promise<void>;
    /** Every page's tiles, as boxes in the page's own pixels. */
    pageTiles(): Box[][];
    currentPage(): number;
    /** Put a picture on a page in a box (one undo step), and show that page. */
    placeTile(page: number, box: Box, picture: HTMLImageElement): void;
    /** Replace the pictures on the board, each by the one the map gives for it (keyed by the picture as a data URL; a picture not in the map stays), as one undo step. */
    repicture(map: ReadonlyMap<string, HTMLImageElement>): void;
    /** The project's own settings now (its style, grid, timing correction), for a board made again from the Result view; undefined where the Result view is not showing. */
    settings(): Promise<import('../teach/compile-board').BoardInput['settings'] | undefined>;
    /** The board as it is: each page and each tile's box and picture (a data URL). */
    snapshot(): { width: number; height: number; tiles: { x: number; y: number; width: number; height: number; picture: string }[] }[];
    /**
     * The round loop and the canon's marks on the video now, and the tile of `snapshot()` at each place they name: for a
     * board made again from the Result view, whose marks go with their cards into the video made again.
     */
    marks(): BoardMarks;
    /** Say which marks could not go with their cards into a video made again (the note under the app bar). */
    marksCleared(cleared: readonly ClearedMark[]): void;
    /** The page's door for opening a made project; `busy` shows the message, or null to come back to the Define view. */
    openDoor(): SetDoor;
    /** What a person using a screen reader should hear. */
    say(text: string): void;
    /** Saving and exporting wait until `work` settles: the audio being made again after a change on the Result view. */
    holdExports(work: Promise<unknown>): void;
    /**
     * Hear each project that opens: the music a board made from cards was made with (its file's, format 0.2.1), whether
     * its tracks came with it (they are held already), and the view it opened on.
     */
    onOpened(listener: (opened: { music?: BoardResource; songs: boolean; view: string }) => void): void;
}

export type MakeResult = { ok: true } | { ok: false; message: string };

/** A blob as a data URL. A picture held that way is saved into undo snapshots as it is; one loaded from a file address would be drawn out and re-encoded each time. */
const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('The picture could not be read.'));
    reader.readAsDataURL(blob);
});

const loaded = new Map<string, Promise<HTMLImageElement>>();
/** Which card a picture is, by the picture's own data URL: how a tile is known as a card after an undo has decoded it again. */
const cardBySrc = new Map<string, { card: string; beats?: number; bare?: boolean; note?: boolean }>();

function cardPicture(id: string): Promise<HTMLImageElement> {
    let p = loaded.get(id);
    if (!p) {
        const file = Object.hasOwn(CARD_FILES, id) ? CARD_FILES[id] : undefined;
        p = (async () => {
            if (!file) throw new Error(`No picture for the card "${id}".`);
            const response = await fetch(file.url);
            if (!response.ok) throw new Error(`The picture for "${id}" could not be loaded.`);
            const src = await asDataUrl(await response.blob());
            cardBySrc.set(src, { card: id });
            return new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error(`The picture for "${id}" could not be read.`));
                img.src = src;
            });
        })();
        p.catch(() => loaded.delete(id));
        loaded.set(id, p);
    }
    return p;
}

/**
 * The length of a note as the note that is that long, in a dark badge: 1 beat a crotchet (a filled head and a stem), 2 a
 * minim (an open head and a stem), 3 a dotted minim, 4 a semibreve (an open head alone). It is drawn, not a picture file.
 */
function drawNoteBadge(ctx: CanvasRenderingContext2D, beats: number, x: number, y: number, w: number, h: number) {
    const ink = '#1b1740';
    // A white badge in the card's own frame colour, so it reads as part of the card, with the note large and plain inside it.
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = ink;
    ctx.lineWidth = h * 0.045;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h * 0.22);
    ctx.fill();
    ctx.stroke();
    const open = beats >= 2, stem = beats !== 4, dotted = beats === 3;
    const wide = beats === 4;
    const rx = h * (wide ? 0.3 : 0.25), ry = h * (wide ? 0.2 : 0.18), tilt = wide ? -0.15 : -0.42;
    const cx = x + w * (dotted ? 0.38 : wide ? 0.5 : 0.42), cy = y + h * (wide ? 0.5 : 0.7);
    ctx.fillStyle = ink; ctx.strokeStyle = ink;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, tilt, 0, Math.PI * 2);
    if (open) {
        // an open head is the same oval with a slanted hole cut out of it
        ctx.ellipse(cx, cy, rx * 0.58, ry * 0.48, wide ? tilt + 1.2 : tilt - 0.75, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
    } else {
        ctx.fill();
    }
    if (stem) {
        ctx.lineWidth = h * 0.065;
        ctx.beginPath();
        ctx.moveTo(cx + rx * 0.9, cy - ry * 0.2);
        ctx.lineTo(cx + rx * 0.9, y + h * 0.12);
        ctx.stroke();
    }
    if (dotted) {
        ctx.beginPath();
        ctx.arc(cx + rx + h * 0.13, cy + ry * 0.2, h * 0.055, 0, Math.PI * 2);
        ctx.fill();
    }
}

/** A Pitch card held for some beats: the card with a label ("2 beats") in its top-left corner, so the length shows on the board and in the video, and so the picture itself says how long the note lasts (it survives undo, save and reload as the card's own picture does). */
const held = new Map<string, Promise<HTMLImageElement>>();
function heldPicture(id: string, beats: number, bare = false, note = false): Promise<HTMLImageElement> {
    const key = `${id}:${beats}:${bare}:${note}`;
    let p = held.get(key);
    if (!p) {
        p = (async () => {
            const base = await cardPicture(bare ? `${id}-bare` : id);
            const side = Math.max(base.naturalWidth, base.naturalHeight);
            const canvas = document.createElement('canvas');
            canvas.width = side; canvas.height = side;
            const ctx = canvas.getContext('2d')!;
            ctx.drawImage(base, 0, 0, side, side);
            const size = side * 0.085;
            // The corner the set's pictures leave free: the top left, or the top right of a stave card (its clef is on the left, its word at the bottom).
            const right = RESOURCE_SETS.find((s) => s.cards.some((c) => c.id === id))?.badge === 'top-right';
            const corner = (w: number, h: number) => (right ? [side * (1 - 0.115) - w, side * 0.115] : [side * 0.115, side * 0.115]);
            if (note) {
                const [x, y] = corner(side * 0.2, side * 0.2);
                drawNoteBadge(ctx, beats, x, y, side * 0.2, side * 0.2);
            } else {
                const label = beats === 1 ? '1 beat' : `${beats} beats`;
                ctx.font = `700 ${size}px Andika, sans-serif`;
                const padX = size * 0.55, padY = size * 0.35;
                const w = ctx.measureText(label).width + padX * 2, h = size + padY * 2;
                const [x, y] = corner(w, h);
                ctx.fillStyle = '#1b1740';
                ctx.beginPath();
                ctx.roundRect(x, y, w, h, h / 2);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, x + padX, y + h / 2 + size * 0.03);
            }
            const src = canvas.toDataURL('image/jpeg', 0.92);
            cardBySrc.set(src, { card: id, beats, bare, note });
            return new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error(`The picture for "${id}" could not be read.`));
                img.src = src;
            });
        })();
        p.catch(() => held.delete(key));
        held.set(key, p);
    }
    return p;
}

/** Whether the cards of a set that has a picture without its word show that one (the "Show the word" box is off). */
let bareWord = false;
const cardFileId = (id: string, set: ResourceSet) => (set.bare && bareWord ? `${id}-bare` : id);

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

/** Fill the tray with a set's cards, in order. */
function fillTray(tray: HTMLElement, set: ResourceSet, place: (cardId: string) => void) {
    tray.replaceChildren();
    tray.setAttribute('aria-label', `${set.title}: press one to put it in the next empty slot`);
    for (const card of set.cards) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tray-card';
        button.dataset.card = card.id;
        button.setAttribute('aria-label', `Place ${card.name} (${card.says})`);
        const file = Object.hasOwn(CARD_FILES, cardFileId(card.id, set)) ? CARD_FILES[cardFileId(card.id, set)] : undefined;
        if (file) {
            const img = document.createElement('img');
            img.src = file.url;
            img.alt = '';
            img.loading = 'lazy';
            button.append(img);
        }
        const word = document.createElement('span');
        word.textContent = card.name;
        button.append(word);
        button.addEventListener('click', () => place(card.id));
        tray.append(button);
    }
}

/**
 * What changes the board's pictures (a card placed, the pictures swapped by the word box, the board read to make the
 * video) is done one at a time, in the order asked. A picture takes a moment to draw, and a swap replaces the pictures on
 * the board as it finds them: two that overlapped started from the same board, and the one finishing last found nothing it
 * knew, so the board kept pictures the box no longer asked for (the box turned off and on again left the words hidden).
 */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = turn.then(work);
    turn = run.catch(() => undefined);
    return run;
}

/** The controls under the tray (a card's length, the word on the hands, the other screen) and the button that makes the video; and the audio's own panel on the Result view. */
function wireControls(door: MakeDoor, set: ResourceSet) {
    const controls = byId('make-controls'), go = byId<HTMLButtonElement>('btn-make-video');
    const beatsField = byId('make-beats-field');
    const wordField = byId('make-word-field'), wordBox = byId<HTMLInputElement>('make-word');
    if (wordField && wordBox) {
        wordField.hidden = !set.bare;
        wordBox.checked = true;
        const wordLabel = wordField.querySelector('span');
        if (wordLabel) wordLabel.textContent = set.bareLabel ?? 'Show the word';
        const [what, words] = set.id === 'notation' ? ['notes', 'pitches'] : ['hands', 'words'];
        // One kind of picture at a time: the box changes the tray at once, then, in turn, the pictures of the cards already on the board (one undo step) and the next ones placed.
        wordBox.onchange = () => {
            bareWord = !wordBox.checked;
            const bare = bareWord;
            const tray = byId('resource-tray');
            tray?.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
                const id = (img.closest('[data-card]') as HTMLElement | null)?.dataset.card;
                if (id !== undefined && Object.hasOwn(CARD_FILES, cardFileId(id, set))) img.src = CARD_FILES[cardFileId(id, set)].url;
            });
            return inTurn(async () => {
                const swaps = new Map<string, HTMLImageElement>();
                for (const page of door.snapshot()) {
                    for (const t of page.tiles) {
                        const known = cardBySrc.get(t.picture);
                        if (known?.beats === undefined || (known.bare ?? false) === bare || !set.cards.some((c) => c.id === known.card)) continue;
                        try { swaps.set(t.picture, await heldPicture(known.card, known.beats, bare, known.note ?? false)); } catch (e) { door.say((e as Error).message); return; }
                    }
                }
                if (swaps.size > 0) door.repicture(swaps);
                door.say(bare ? `Showing the ${what} without their ${words}.` : `Showing the ${what} with their ${words}.`);
            });
        };
    }
    if (!controls || !go) return;
    if (beatsField) beatsField.hidden = set.timing !== 'held';
    // The other cards of the area are another screen, not a group on this one: a board never mixes the two. The switch
    // names both kinds, in the same order on both screens; the one on show is marked, the other is a link to its screen.
    const kinds = byId<HTMLElement>('make-kinds');
    const other = set.other ? resourceSetFor(set.other.id) : undefined;
    if (kinds && other) {
        const pair = [set, other].sort((a, b) => RESOURCE_SETS.indexOf(a) - RESOURCE_SETS.indexOf(b));
        kinds.replaceChildren(...pair.map((s) => {
            if (s === set) {
                const here = document.createElement('span');
                here.setAttribute('aria-current', 'page');
                here.textContent = s.kind;
                return here;
            }
            const there = document.createElement('a');
            there.href = `/resource-creator-${s.id}/`;
            there.textContent = s.kind;
            return there;
        }));
        kinds.hidden = false;
    }
    controls.hidden = false;

    wireAudio(door, set);
    go.onclick = async () => {
        go.disabled = true;
        try { await inTurn(() => build(door, set, false)); } finally { go.disabled = false; }
    };
}

/** What the audio is chosen to be. It is set on the Result view (the Audio button, below Style) and is what the board is made with: these are the first choices. */
const audio = { tempo: 80, instrument: DEFAULT_INSTRUMENT as string, sound: DEFAULT_PITCH_SOUND as string, beat: true, countIn: 4, tonic: 60 };

/**
 * The key a board of bells or hand signs is made in: the one last chosen on this device, or C. Do sounds where the key
 * puts it; the cards are the same in any key. (Stave and pitch cards are written pitches: they take no key.)
 */
const KEY_KEPT = 'seesong.make.key';
function keptKey(): number {
    try { const v = Number(localStorage.getItem(KEY_KEPT)); return isKey(v) ? v : 60; } catch { return 60; }
}
function keepKey(tonic: number): void {
    try { localStorage.setItem(KEY_KEPT, String(tonic)); } catch { /* private browsing: not kept */ }
}
/** Whether a set's cards are scale points (bells, hand signs), heard in a key, rather than written pitches. */
const inAKey = (set: ResourceSet) => set.cards.every((c) => Object.hasOwn(CARD_NOTES, c.id));

/** The card of `set` an event of a board's music is: the one that sounds that way (src/teach/compile-board.ts, read backwards). */
function cardOfEvent(set: ResourceSet, event: RhythmEvent | PitchEvent): string | undefined {
    if (set.timing === 'held') {
        const e = event as PitchEvent;
        return set.cards.find((c) => {
            const point = Object.hasOwn(CARD_PITCHES, c.id) ? scalePointOf(60, CARD_PITCHES[c.id]) : CARD_NOTES[c.id];
            return !!point && point.degree === e.degree && point.octave === e.octave;
        })?.id;
    }
    const shape = shapeOf(event as RhythmEvent);
    return set.cards.find((c) => Object.hasOwn(CARD_BEATS, c.id) && shapeOf({ beats: CARD_LENGTH[c.id] ?? 1, onsets: CARD_BEATS[c.id] }) === shape)?.id;
}

/**
 * Learn which card each tile of a reopened board is, from the music it was made with: its tiles in reading order are its
 * events in order, one for one. A held card's picture in a video carries its note and was drawn on the page that made the
 * board, so this page cannot know it by its picture. False when the board no longer matches its music (it was changed
 * somewhere else), and then nothing is learnt.
 */
function learnCards(door: MakeDoor, set: ResourceSet, music: BoardResource): boolean {
    const tiles = door.snapshot().flatMap((p) => readingOrder(p.tiles).map((i) => p.tiles[i]));
    const events = music.definition.events;
    if (tiles.length !== events.length) return false;
    const cards = events.map((e) => cardOfEvent(set, e));
    if (cards.some((c) => c === undefined)) return false;
    tiles.forEach((t, i) => {
        if (cardBySrc.has(t.picture)) return;
        cardBySrc.set(t.picture, set.timing === 'held' ? { card: cards[i]!, beats: events[i].beats, note: true } : { card: cards[i]! });
    });
    return true;
}

/**
 * Make the project from the board as it is and open it: the first time from the board (Make my video), and again,
 * in place, each time the audio is changed on the Result view (`again`), which keeps what the person chose for
 * the video's look.
 */
async function build(door: MakeDoor, set: ResourceSet, again: boolean): Promise<boolean> {
    const board = door.snapshot();
    // The marks on the video now, taken with the board whose tiles they name, go with their cards into the one made
    // again: a round loop or a canon's marks were lost each time the audio was made again (KD83).
    const marks = again ? door.marks() : undefined;
    // On the board a held card says its length in words ("2 beats"); in the video it is the note that long (a crotchet, a minim...), so the pictures the project is made from carry the notes.
    let pages: BoardPage[];
    try {
        pages = await Promise.all(board.map(async (p) => ({
            width: p.width, height: p.height,
            tiles: await Promise.all(p.tiles.map(async (t) => {
                const known = cardBySrc.get(t.picture);
                if (known === undefined || !set.cards.some((c) => c.id === known.card)) return t;
                const base = { ...t, card: known.card, ...(known.beats === undefined ? {} : { beats: known.beats }) };
                if (known.beats === undefined || known.note) return base;
                return { ...base, picture: (await heldPicture(known.card, known.beats, known.bare ?? false, true)).src };
            })),
        })));
    } catch (e) {
        door.say((e as Error).message);
        return false;
    }
    const settings = again ? await door.settings() : undefined;
    const openDoor = door.openDoor();
    let made;
    try {
        made = compileBoard({
            title: set.boardTitle, area: set.timing === 'held' ? 'pitch' : 'rhythm', set: set.id, pages, tempo: audio.tempo,
            instrument: audio.instrument, sound: audio.sound, beat: audio.beat, countIn: audio.countIn, ...(inAKey(set) ? { tonic: audio.tonic } : {}),
            ...(settings ? { settings } : {}), ...(settings && marks ? { marks } : {}),
        });
    } catch (e) {
        door.say(e instanceof BoardError ? e.message : 'The board could not be timed.');
        if (!(e instanceof BoardError)) console.error(e);
        return false;
    }
    if (!again) openDoor.busy('Making your video...');
    const wav = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'audio/wav' });
    const result: SetOpenResult = await openMade(openDoor, made.project, { full: wav(made.full, made.fileNames.full), backing: wav(made.backing, made.fileNames.backing) });
    if (result.ok === false) { openDoor.busy(null); if (result.message) door.say(result.message); return false; }
    if (made.cleared.length) door.marksCleared(made.cleared);
    return true;
}

/**
 * The Audio button and its panel on the Result view: what the notes sound like, the tempo, the beat, the count-in and, for
 * bells and hand signs, the key. A change makes the audio and the timing again, a moment after the last one.
 */
function wireAudio(door: MakeDoor, set: ResourceSet) {
    const button = byId<HTMLButtonElement>('btn-toggle-audio'), panel = byId<HTMLDetailsElement>('audio-settings-details');
    const sound = byId<HTMLSelectElement>('audio-sound'), soundLabel = byId('audio-sound-label'), tempo = byId<HTMLInputElement>('audio-tempo'), tempoOut = byId('audio-tempo-value');
    const countIn = byId<HTMLSelectElement>('audio-countin'), beat = byId<HTMLInputElement>('audio-beat'), status = byId('audio-status');
    const key = byId<HTMLSelectElement>('audio-key'), keyField = byId('audio-key-field');
    if (!button || !panel || !sound || !soundLabel || !tempo || !tempoOut || !countIn || !beat || !status || !key || !keyField) return;
    const pitch = set.timing === 'held';
    const keyed = inAKey(set);
    Object.assign(audio, { tempo: 80, instrument: DEFAULT_INSTRUMENT, sound: DEFAULT_PITCH_SOUND, beat: true, countIn: 4, tonic: keptKey() });
    keyField.hidden = !keyed;
    key.replaceChildren(...KEYS.map((t) => { const o = document.createElement('option'); o.value = String(t); o.textContent = keyName(t); return o; }));
    key.value = String(audio.tonic);
    soundLabel.textContent = pitch ? 'Sound' : 'Instrument';
    sound.replaceChildren(...(pitch ? PITCH_SOUNDS : INSTRUMENTS).map((i) => { const o = document.createElement('option'); o.value = i.id; o.textContent = i.name; return o; }));
    sound.value = pitch ? audio.sound : audio.instrument;
    tempo.min = String(RHYTHM_LIMITS.tempo.min);
    tempo.max = String(RHYTHM_LIMITS.tempo.max);
    tempo.value = String(audio.tempo);
    countIn.value = String(audio.countIn);
    beat.checked = audio.beat;
    const showTempo = () => { tempoOut.textContent = `${tempo.value} beats a minute`; };
    showTempo();
    tempo.oninput = showTempo;

    let timer: ReturnType<typeof setTimeout> | undefined, running = false, queued = false;
    // From a change until the audio is made from the last one, saving and exporting wait: a video asked for in between
    // would be made from the project as it was, at the old tempo, or have it replaced while it is being made.
    let settled: (() => void) | null = null;
    const hold = () => {
        if (settled) return;
        door.holdExports(new Promise<void>((resolve) => { settled = resolve; }));
    };
    const run = async () => {
        if (running) { queued = true; return; }
        running = true;
        status.textContent = 'Making the audio again...';
        let made = false;
        try { made = await build(door, set, true); } catch (e) { console.error('The audio could not be made again:', e); } finally { running = false; }
        status.textContent = made ? 'The audio is ready.' : 'The audio could not be made; the video is as it was.';
        if (queued) { queued = false; void run(); return; }
        // A change made meanwhile is still to come: what waits, waits for that one too.
        if (timer === undefined && settled) { const done = settled; settled = null; done(); }
    };
    const changed = () => {
        audio.tempo = Number(tempo.value);
        audio.countIn = Number(countIn.value);
        audio.beat = beat.checked;
        if (pitch) audio.sound = sound.value; else audio.instrument = sound.value;
        if (keyed && isKey(Number(key.value))) { audio.tonic = Number(key.value); keepKey(audio.tonic); }
        hold();
        clearTimeout(timer);
        timer = setTimeout(() => { timer = undefined; void run(); }, 250);
    };
    for (const el of [sound, tempo, countIn, beat, key]) el.onchange = changed;

    /** The panel as `audio` is. A count-in the list does not offer is added to it, so the panel says what the board has. */
    const showAudio = () => {
        sound.value = pitch ? audio.sound : audio.instrument;
        tempo.value = String(audio.tempo);
        showTempo();
        if (![...countIn.options].some((o) => o.value === String(audio.countIn))) {
            const o = document.createElement('option');
            o.value = String(audio.countIn);
            o.textContent = `${audio.countIn} beats`;
            countIn.append(o);
        }
        countIn.value = String(audio.countIn);
        beat.checked = audio.beat;
        key.value = String(audio.tonic);
    };
    // A board opened from a file comes back as it was made: its tempo, sound, count-in, beat and key on the panel (it
    // came back at the first choices, 80 beats a minute and Clap, before), and, where its tracks did not come with it,
    // the tracks made again from them. What this panel makes itself opens the same way and is left alone.
    door.onOpened(({ music, songs, view }) => {
        if (!music || running) return;
        if (music.set !== set.id) {
            const other = RESOURCE_SETS.find((s) => s.id === music.set);
            status.textContent = `This board was made from ${other ? `the ${other.kind} cards` : 'other cards'}. Open it from those cards in Create to change its audio.`;
            door.say(status.textContent);
            return;
        }
        const def = music.definition;
        audio.tempo = def.tempo;
        audio.countIn = def.countIn;
        audio.beat = music.sound.beat;
        if (pitch) audio.sound = PITCH_SOUNDS.some((s) => s.id === music.sound.sound) ? music.sound.sound! : DEFAULT_PITCH_SOUND;
        else audio.instrument = INSTRUMENTS.some((i) => i.id === music.sound.instrument) ? music.sound.instrument! : DEFAULT_INSTRUMENT;
        if (keyed && 'tonic' in def && isKey(def.tonic)) audio.tonic = def.tonic;
        showAudio();
        status.textContent = '';
        if (!songs && view === 'result-view') {
            if (!learnCards(door, set, music)) {
                status.textContent = 'This board no longer matches the music it was made with, so its audio was not made again.';
                door.say(status.textContent);
                return;
            }
            hold();
            clearTimeout(timer);
            timer = undefined;
            void run();
        }
    });

    // The button opens and shuts the panel; it and the Style panel take the same place, so opening one shuts the other.
    button.hidden = false;
    const show = () => { button.classList.toggle('is-active', panel.open); button.setAttribute('aria-expanded', String(panel.open)); };
    button.onclick = () => {
        panel.open = !panel.open;
        if (panel.open) { const style = byId<HTMLDetailsElement>('visual-settings-details'); if (style?.open) byId('btn-toggle-settings')?.click(); }
        show();
    };
    panel.addEventListener('toggle', show);
}

/**
 * Open the board maker for an area: starts a blank board straight away, with the area's cards as a tray along the
 * bottom and the tempo and instrument beside it. Returns what went wrong if the area has no cards.
 */
export async function prepareMake(areaId: string, door: MakeDoor): Promise<MakeResult> {
    const set = resourceSetFor(areaId);
    if (!set) return { ok: false, message: `There are no cards to make a board from called "${areaId.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 40)}".` };
    const tray = byId('resource-tray');
    if (!tray) return { ok: false, message: 'This page cannot make a board.' };

    const cells = gridCells(BOARD_GRID);
    const place = (cardId: string) => {
        // The card as the controls are when it is pressed: its length, and its picture with or without the word.
        const beatsChoice = byId<HTMLSelectElement>('make-beats');
        const beats = set.timing === 'held' ? Number(beatsChoice?.value ?? 1) : 0;
        const bare = set.bare === true && bareWord;
        return inTurn(async () => {
            let picture: HTMLImageElement;
            try { picture = set.timing === 'held' ? await heldPicture(cardId, beats, bare) : await cardPicture(cardId); } catch (e) { door.say((e as Error).message); return; }
            // Everything from here is synchronous, so two quick presses cannot take the same slot.
            const slot = nextFreeSlot(cells, door.pageTiles(), door.currentPage());
            const card = set.cards.find((c) => c.id === cardId)!;
            if (!slot) { door.say('Every slot is full. Add a page to keep going.'); return; }
            door.placeTile(slot.page, cells[slot.cell], picture);
            door.say(`${card.name}${beats > 0 ? `, held for ${beats} ${beats === 1 ? 'beat' : 'beats'},` : ''} placed in slot ${slot.cell + 1} of ${cells.length}${door.pageTiles().length > 1 ? `, page ${slot.page + 1}` : ''}.`);
        });
    };

    bareWord = false;
    await door.start();
    // Their pictures are fetched now, so a tile can be told to be a card (by its picture) from the first click.
    await Promise.all(set.cards.flatMap((c) => [cardPicture(c.id).catch(() => undefined), ...(set.bare ? [cardPicture(`${c.id}-bare`).catch(() => undefined)] : [])]));
    fillTray(tray, set, place);
    tray.hidden = false;
    wireControls(door, set);
    return { ok: true };
}
