// Opening a project made in memory (a Rhythm board timed from a tempo) in the See Song player.
//
// What is made goes in through the same door as a saved file: the page gives `openMade` a `door`, the
// few things only the page can reach (its two audio slots, its loader), and this file does the rest.
// Nothing here clicks a file input, calls `handleFiles` or reproduces the Upload view, and nothing here
// knows about the page beyond the door, so this file is not a second app.
//
// It is a separate file on purpose. The page imports it only when a board is made (src/workspace/make-board.ts
// fetches it), so See Song itself is no bigger for a teacher who never makes one.

import type { LoadOutcome } from '../project';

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

/** The project being opened here, for as long as its loading lasts (see `openingHere`). */
let opening: unknown = null;
/**
 * The project made on this page that is being opened now, or null: how whoever hears each project that opens tells a
 * video just made here from another one. (One the person chose meanwhile can open while this one is still loading.)
 */
export const openingHere = (): unknown => opening;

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
    opening = project;
    try {
        const { outcome, dropped } = await door.load(project);
        // A project the person chose after this one has opened: nothing to say, and nothing of theirs to undo.
        if (dropped) failure = ' ';
        else if (outcome.ok === false) failure = `The set could not be opened: ${outcome.issues.filter((i) => i.level === 'error').map((i) => i.message).join(' ')}`;
    } catch (err) {
        console.error('Opening a set failed:', err);
        failure = 'The set could not be opened.';
    } finally {
        opening = null;
    }
    if (failure) {
        if (door.files.audioVocal === tracks.full) door.files.audioVocal = before.full;
        if (door.files.audioBacking === tracks.backing) door.files.audioBacking = before.backing;
    }
    door.refresh();
    return failure ? { ok: false, message: failure.trim() } : { ok: true };
}
