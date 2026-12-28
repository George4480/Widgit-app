// Boards as Rhythm's, Pitch's and Notation's Create make them and Save writes them: the project a board's own compiler
// builds (src/teach/compile-board.ts, compile-stave.ts), as the text of its file. For tests that bring saved boards
// together (the Ensemble page, test/e2e/ensemble.spec.ts; the arrangement's unit tests), so that each starts from what a
// teacher's file would hold and not from something written by hand to look like it.
//
// A file's name is whatever a test gives it. The name Save itself would give is savedName's: a test that is about what
// a part is called uses that, since a teacher's file has it unless they changed it.
//
// The pictures are one-pixel stand-ins: a part takes a board's music, never its pictures.
import { NEW_TUNE, write, type StaveTune } from '../../../src/notation/stave-board';
import type { BoardResource } from '../../../src/project/resources';
import { compileBoard, type BoardPage } from '../../../src/teach/compile-board';
import { compileStave } from '../../../src/teach/compile-stave';

const PIC = 'data:image/jpeg;base64,/9j/4AAQ';

/** A card on a board: its id and, for a card that is held (a bell, a hand sign, a note card), how many beats. */
export type BoardCard = readonly [card: string, beats?: number];

const pageOf = (cards: readonly BoardCard[]): BoardPage => ({
    width: 794, height: 1123,
    tiles: cards.map(([card, beats], i) => ({ x: (i % 4) * 180, y: Math.floor(i / 4) * 180, width: 150, height: 150, picture: `${PIC}${card}`, card, ...(beats ? { beats } : {}) })),
});

/** A saved file: its name, and its text. */
export interface SavedBoard {
    readonly name: string;
    readonly text: string;
    /** The music its project keeps: what a part is a copy of. */
    readonly music: BoardResource;
}

const saved = (name: string, project: { readonly resources?: readonly BoardResource[] }): SavedBoard => ({ name, text: JSON.stringify(project), music: project.resources![0] });

/** A board of cards (`set`: rhythm, syllables, pitch, handsigns, pitches, notation), saved as `name`. */
export function cardBoard(name: string, set: string, cards: readonly BoardCard[], over: Partial<Parameters<typeof compileBoard>[0]> = {}): SavedBoard {
    const rhythm = set === 'rhythm' || set === 'syllables';
    return saved(name, compileBoard({ title: `My ${set} board`, area: rhythm ? 'rhythm' : 'pitch', set, pages: [pageOf(cards)], tempo: 60, ...(rhythm ? { instrument: 'woodblock' } : {}), ...over }).project);
}

/** A tune written box after box, as the stave's editor writes it: each a step of the stave (null for a rest) and its beats. */
export function tuneOfSteps(notes: readonly (readonly [step: number | null, beats: number])[], over: Partial<StaveTune> = {}): StaveTune {
    let tune: StaveTune = { ...NEW_TUNE, ...over };
    let at = 0;
    for (const [step, beats] of notes) { tune = write(tune, at, step, beats); at += step === null ? 1 : beats; }
    return tune;
}

/** A tune written on the stave in Notation, saved as `name`. */
export function staveBoard(name: string, tune: StaveTune, over: { readonly tempo?: number; readonly sound?: string; readonly countIn?: number } = {}): SavedBoard {
    return saved(name, compileStave({ title: 'My Notation board', tune, tempo: over.tempo ?? 80, sound: over.sound ?? 'bell', ...(over.countIn !== undefined ? { countIn: over.countIn } : {}), picture: (place) => `${PIC}${place.kind}${place.n}` }).project);
}

/** The release fixture: G major, 4/4: G4 (a beat), A4 (two), F sharp 4 (two, over the bar line), a rest, G4 (two). */
export const RELEASE_TUNE = tuneOfSteps([[2, 1], [3, 2], [1, 2], [null, 1], [2, 2]], { tonic: 55 });

/**
 * The name the app gives the file of a board with this title: Save's ("<title>_project.json") or Save all's
 * ("<title>.seesong"), with an underscore wherever the title has anything but a letter, a digit, a hyphen or an
 * underscore (index.tsx: projectFileBase, saveProjectJson and the package's own).
 */
export function savedName(title: string, how: 'save' | 'save-all' = 'save'): string {
    const base = title.replace(/[^a-zA-Z0-9-_]+/g, '_').replace(/^_+|_+$/g, '') || 'see-song';
    return how === 'save' ? `${base}_project.json` : `${base}.seesong`;
}
