// Opening a Rhythm set in the See Song player.
//
// A set is made in memory (src/teach/compile.ts) and goes in through the same door as a saved
// file: the page gives `openSet` a `door`, the few things only the page can reach (its two audio
// slots, its loader, its Upload view), and this file does the rest. Nothing here clicks a file
// input, calls `handleFiles` or reproduces the Upload view, and nothing here knows about the page
// beyond the door, so this file is not a second app.
//
// It is a separate file on purpose. The page imports it only when the address says `?set=<id>`,
// so See Song itself is no bigger for a teacher who never opens a set.

import type { LoadOutcome } from '../project';
import { RhythmError } from '../music/rhythm';
import { NoArtError, NoCardError, type CardArt } from '../teach/cards';
import { cardsUsedBy, findSet } from '../teach/catalogue';
import { compile } from '../teach/compile';
import { CARD_FILES } from './card-art';

/** An empty message means there is nothing to say: a project the person chose has opened instead. */
export type SetOpenResult = { ok: true } | { ok: false; message: string };

/** What the page lends: the parts of itself a set has to go through. */
export interface SetDoor {
    /** The two places the Upload view holds a song. A set's Full track goes in the first and its Backing track in the second. */
    files: { audioVocal: File | null; audioBacking: File | null };
    /** Name a held file by what it contains, so a saved project can say what it was timed against. */
    hold(file: File): void;
    /** Load a project through the loader the Load button uses. `dropped`: a project chosen after this one opened first, so this one did not. */
    load(project: unknown): Promise<{ outcome: LoadOutcome; dropped: boolean }>;
    /** Draw the Upload view's list of files again. */
    refresh(): void;
    /** Show that a set is being fetched and made (a message), or that it could not be opened (null: back to where the person was). */
    busy(message: string | null): void;
}

/** The bytes at an address; the page's own fetch unless a test gives another. */
export type FetchBytes = (url: string) => Promise<Uint8Array>;

const pageFetch: FetchBytes = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
};

/** A name from an address, cut and cleaned so it can be shown in a sentence. */
const shown = (name: string): string => (name.length > 60 ? `${name.slice(0, 57)}...` : name).replace(/[\u0000-\u001f\u007f]/g, ' ');

/**
 * Hold a made set's two tracks where the Upload view holds a song and load its project. If it cannot be
 * opened, what the Upload view held before is put back, slot by slot and only where the slot still holds this
 * set's own track (a song the person chose meanwhile is theirs), and the reason is returned.
 */
export async function openMade(door: SetDoor, project: unknown, tracks: { full: File; backing: File }): Promise<SetOpenResult> {
    const before = { full: door.files.audioVocal, backing: door.files.audioBacking };
    door.files.audioVocal = tracks.full;
    door.files.audioBacking = tracks.backing;
    door.hold(tracks.full);
    door.hold(tracks.backing);

    let failure = '';
    try {
        const { outcome, dropped } = await door.load(project);
        // A project the person chose after this one has opened: nothing to say, and nothing of theirs to undo.
        if (dropped) failure = ' ';
        else if (outcome.ok === false) failure = `The set could not be opened: ${outcome.issues.filter((i) => i.level === 'error').map((i) => i.message).join(' ')}`;
    } catch (err) {
        console.error('Opening a set failed:', err);
        failure = 'The set could not be opened.';
    }
    if (failure) {
        if (door.files.audioVocal === tracks.full) door.files.audioVocal = before.full;
        if (door.files.audioBacking === tracks.backing) door.files.audioBacking = before.backing;
    }
    door.refresh();
    return failure ? { ok: false, message: failure.trim() } : { ok: true };
}

export async function openSet(id: string, door: SetDoor, fetchBytes: FetchBytes = pageFetch): Promise<SetOpenResult> {
    const info = findSet(id);
    if (!info) return { ok: false, message: `There is no Rhythm set called "${shown(id)}".` };

    door.busy(`Opening "${info.title}"...`);
    const fail = (message: string): SetOpenResult => { door.busy(null); return { ok: false, message }; };

    // The pictures this set needs, and only those.
    const art: Record<string, CardArt> = {};
    try {
        const cards = cardsUsedBy(info);
        const files = cards.map((card) => {
            const file = Object.hasOwn(CARD_FILES, card.id) ? CARD_FILES[card.id] : undefined;
            if (!file) throw new NoArtError(card.id);
            return file;
        });
        const bytes = await Promise.all(files.map((f) => fetchBytes(f.url)));
        cards.forEach((card, i) => { art[card.id] = { mime: files[i].mime, bytes: bytes[i] }; });
    } catch (e) {
        if (e instanceof NoArtError) return fail(`"${info.title}" could not be opened: ${e.message}`);
        return fail(`The pictures for "${info.title}" could not be loaded, so it was not opened. Check the connection and reload the page to try again.`);
    }

    let made;
    try {
        made = compile({ definition: info.definition, cards: info.cards, art });
    } catch (e) {
        if (e instanceof RhythmError || e instanceof NoCardError || e instanceof NoArtError || e instanceof Error) {
            return fail(`"${info.title}" could not be made: ${e.message}`);
        }
        throw e;
    }

    const wav = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'audio/wav' });
    const result = await openMade(door, made.project, { full: wav(made.full, made.fileNames.full), backing: wav(made.backing, made.fileNames.backing) });
    if (result.ok === false) door.busy(null);
    return result;
}
