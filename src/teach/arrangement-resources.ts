// What can be made of a piece for a class and for each of its groups, worked out from the piece as it stands: which
// files, what each is of, what each is called as a download and, where one cannot be made, why. Nothing is chosen but
// which: how it goes, how it looks and what is heard are the piece's own, so every file of a piece is the one piece.
//
// Pure: it makes no file. The Export sheet shows what is said here (src/ensemble/export-sheet.ts), and what makes a file
// is given its `make` and the piece (src/ensemble/make-video.ts, src/ensemble/make-paper.ts).

import { levelsOf, type Arrangement, type Hear, type Part } from '../music/arrangement';
import { fileTitle } from '../music/arrangement-file';
import { partProblems, type PartProblem } from './arrangement';

/**
 * A file that can be made of a piece: a video, and what is heard in it; or pages to print, of one part, by its id, or (null)
 * of the whole piece, which are its score and then every part's own.
 */
export type Resource =
    | { readonly kind: 'video'; readonly hear: Hear }
    | { readonly kind: 'paper'; readonly of: string | null };

/** One file as it is offered. */
export interface Offer {
    readonly make: Resource;
    /** The one word under its picture. */
    readonly word: 'Video' | 'Alone' | 'Without' | 'PDF';
    /** What it is, whole: for a reader, and under the pointer. It begins with the word. */
    readonly name: string;
    /** What the file is called, but for its ending, which says the kind of file it came out as. */
    readonly file: string;
    /** Why it cannot be made of the piece as it is, in words; null where it can. */
    readonly why: string | null;
}

/** The files that are of one part, or of all of them (`part` null). */
export interface Row {
    readonly part: string | null;
    readonly offers: readonly Offer[];
}

/**
 * What each part is called in the name of a file, in the parts' order. Two names that a page tells apart can come out the
 * same as a file's ("Drum" and "Drum?"), or be the same to a computer that does not tell large letters from small. Then
 * every part has the number of its lane before its name, so that no two are alike whatever the parts are called.
 */
function namesInFiles(parts: readonly Pick<Part, 'name'>[]): string[] {
    const names = parts.map((p, i) => fileTitle(p.name, `Part ${i + 1}`));
    const alike = new Set(names.map((n) => n.toLowerCase())).size < names.length;
    return alike ? names.map((n, i) => `${i + 1} ${n}`) : names;
}

/**
 * The files a piece can be made into: of all its parts together, a video and pages to print; then of each part in the
 * lanes' order, a video of its own part by itself, one of the piece without its sound, and its own pages. A piece of one
 * part has the first two and no others, since they would be the same.
 *
 * A file is offered whether or not it can be made, with why where it cannot. It cannot where anything it would show or
 * sound is something this version has not got: that is said, and not left out of the picture or the sound without a word.
 * (Paper has no sound to be without.) Nor can one where it would hold nothing it is for: a part alone that makes no sound,
 * or the others where none is heard. (The whole piece is made as it is, though every part in it is silent.)
 */
export function resourcesOf(arr: Arrangement): readonly Row[] {
    const problems = partProblems(arr), title = fileTitle(arr.title), names = namesInFiles(arr.parts);
    const heard = (hear: Hear): ReadonlySet<string> => new Set([...levelsOf(arr, hear)].filter(([, level]) => level > 0).map(([id]) => id));
    /** What stands in the way of a file: the lanes it would show that cannot be shown, and the sounds it would have that there are not. */
    const inTheWay = (hear: Hear): PartProblem | undefined => {
        const sounding = heard(hear);
        const shows = (id: string): boolean => hear === null || 'without' in hear || hear.only === id;
        return problems.find((p) => (p.of === 'lane' ? shows(p.part) : sounding.has(p.part)));
    };
    const video = (word: Offer['word'], hear: Hear, name: string, file: string, empty: string | null = null): Offer => (
        { make: { kind: 'video', hear }, word, name: `${word}: ${name}`, file, why: empty ?? inTheWay(hear)?.message ?? null });
    const paper = (of: string | null, name: string, file: string): Offer => (
        { make: { kind: 'paper', of }, word: 'PDF', name: `PDF: ${name}, to print`, file, why: problems.find((p) => p.of === 'lane' && (of === null || p.part === of))?.message ?? null });

    const several = arr.parts.length > 1;
    const all: Row = { part: null, offers: [
        video('Video', null, several ? 'the whole piece, with all the parts' : 'the whole piece', title),
        paper(null, several ? 'the score and each part' : 'the whole piece', title),
    ] };
    if (arr.parts.length < 2) return [all];
    return [all, ...arr.parts.map(({ id, name }, i): Row => ({
        part: id,
        offers: [
            video('Alone', { only: id }, `a video of "${name}" by itself, in time with the piece`, `${title} - ${names[i]} alone`,
                heard({ only: id }).size > 0 ? null : `"${name}" makes no sound. Choose how loud it is, in its settings.`),
            video('Without', { without: id }, `a video of the whole piece, without the sound of "${name}"`, `${title} - without ${names[i]}`,
                heard({ without: id }).size > 0 ? null : `No part is heard with "${name}" left out.`),
            paper(id, `"${name}"`, `${title} - ${names[i]}`),
        ],
    }))];
}
