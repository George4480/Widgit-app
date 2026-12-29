// Do is the first note of the scale, wherever a teacher puts it: movable, or fixed in a key they choose. It is never a
// pitch. So nothing the app says or writes may say that do is a pitch, or is on one: what is named is the key.
//
// Held in two ways: over every word in the app's own code and pages, and over what its sentences about a key come to in
// each key a board can be made in. (That no pitch is written over do, re, mi is held where lanes are drawn: a board of
// bells' video in lanes-draw.test.ts, a piece's in lanes-parts.test.ts.)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { findingsOf } from '../../src/music/arrangement';
import { KEYS, SOLFEGE, keyName, type PitchEvent } from '../../src/music/pitch';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { setTonic, tonalProposals, tonalSaid, tonicChoices, tonicLabel } from '../../src/teach/arrangement-edit';
import { boardOnStave, boardSummary, noteWords } from '../../src/teach/board-stave';

/** A value put into a sentence as it is said: it stands for whatever that may be, a pitch among them. */
const VALUE = '\u0001';
const PITCH = `(?:${VALUE}|[A-G](?:[♯♭]| sharp| flat)?(?![\\w']))`;
/** What may stand between do and a pitch and still make the one the other: marks, and these words. (Not "key": "do, in the key of G" is right.) */
const MARKS = '[\\s:=(/,?→–—-]+', WORDS = '(?:is|has|now|always|a|the|note|pitch|on|at|to|in|fixed|put|sounds|plays|starts|begins|goes|moves|moved|stays|stands|sits|lies|falls)';
const DO = '(?:[Dd]oh?|DO)';
/**
 * Do said to be a pitch, or to be on one, with a value for the pitch or a pitch's own name: "do is C", "Do starts on G", "Do
 * (B flat)"; the other way about: "C is do", "C, Do"; as a label that ends where the pitches beside it begin: "Do is on", over
 * a list of them; and "the pitch do sounds on", "do's pitch".
 */
const DO_AS_A_PITCH = new RegExp([
    `\\b${DO}(?:[’']s)?(?:${MARKS}${WORDS})*${MARKS}${PITCH}`,
    `${PITCH}(?:,| is| =|[=/])? ?\\(?${DO}\\b(?! not| re\\b)`,
    `\\b${DO} (?:${WORDS} )*(?:on|at|now):?\\s*(?=$|<)`,
    `\\b[Pp]itch:? (?:of |for |is )?${DO}\\b`, `\\b${DO}[’']s (?:pitch|note)\\b`,
].join('|'));

/** Every string in a source file, with VALUE where a value is put into it. Comments are not strings. */
function stringsOf(name: string, source: string): string[] {
    const out: string[] = [];
    const walk = (node: ts.Node): void => {
        if (ts.isStringLiteralLike(node)) out.push(node.text);
        else if (ts.isTemplateExpression(node)) out.push([node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(VALUE));
        ts.forEachChild(node, walk);
    };
    walk(ts.createSourceFile(name, source, ts.ScriptTarget.Latest, false, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
    return out;
}
const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    (e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
const PAGES = ['index.html', 'resources/index.html', 'ensemble/index.html', 'resource-creator/index.html'];

describe('do is never said to be a pitch', () => {
    it('is what is looked for: the ways it could be said are found, and what is right is not', () => {
        const bad = ['with do on ${key}', 'Do is ${key}.', 'do is ${key}', 'Do: ${key}', '"Bells" has do on ${key}', 'Do (${key})', 'Do=${key}', 'Do, ${key}', '${key} is do', '${key}, Do', 'Do starts on ${key}', 'Do is fixed on ${key}',
            'Do moves to ${key}', 'Do is the note ${key}', 'Do → ${key}', 'Do’s note: ${key}', 'Where is do? ${key}', 'Do goes on ${key}', 'Do has moved to ${key}'].map((s) => s.replace('${key}', VALUE));
        for (const said of [...bad, 'do is C', 'Do is G.', 'Do: B♭', 'do on E flat', 'do = C', 'do=C', 'do C', 'do/C', 'Do (G)', 'Do, C', 'Do in C', 'C is do', 'C, Do: a minim', 'do sounds on C', 'Do stays on F sharp', 'Do is now G', 'do is the note C', 'do is a C', 'DO is C', 'doh is C',
            '"do" (the pitch do sounds on)', 'the pitch of do', 'Pitch: do', 'do’s pitch', 'do\'s pitch', 'Choose the pitch for do', 'Which pitch is do?', 'Do is on', 'Do stays on', 'Do starts on', 'Do begins on:', 'Do is now', '<label>Do is on</label>'])
            expect(DO_AS_A_PITCH.test(said), said).toBe(true);
        for (const said of ['Do', 'High do', 'Play do', 'do re mi', 'Do. Tune: C.', `Do, in the key of ${VALUE}.`, `Do, held for ${VALUE} beats`, `Key of ${VALUE}`, `${VALUE} do not fit`, 'where do is', 'What to do next', 'Do is a note of the scale', 'Pitch: where do is'])
            expect(DO_AS_A_PITCH.test(said), said).toBe(false);
        expect(stringsOf('a.ts', 'const a = `with do on ${b}: x`; // do is C\nconst c = "do is C";')).toEqual([`with do on ${VALUE}: x`, 'do is C']);
    });

    it('in no string of the app\'s code', () => {
        const files = ['index.tsx', ...sources('src')];
        expect(files.length, 'the app\'s files').toBeGreaterThan(100);
        const said = files.flatMap((f) => stringsOf(f, readFileSync(f, 'utf8')).filter((s) => DO_AS_A_PITCH.test(s)).map((s) => `${f}: ${s.replaceAll(VALUE, '${…}')}`));
        expect(said).toEqual([]);
    });

    it('nor in its pages', () => {
        for (const page of PAGES) {
            const html = readFileSync(page, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
            expect(DO_AS_A_PITCH.exec(html)?.[0], page).toBeUndefined();
        }
    });

    it('nor in what is said of a board on the stave, in any key: the key is named, and solfa is not, there or beside a pitch in the list a reader hears', () => {
        const events = ([1, 2, 3, 4, 5, 6, 7] as const).map((degree): PitchEvent => ({ id: `event-${degree}`, degree, octave: 0, beats: 1 }));
        const solfa = new RegExp(`\\b(?:${SOLFEGE.join('|')})\\b`, 'i');
        expect(['Do', 'High do', 'B flat, Do: a minim, 2 beats'].every((words) => solfa.test(words))).toBe(true);
        let listed = 0;
        for (const tonic of KEYS) {
            const read = boardOnStave({ tonic, events }, { keyed: true });
            const words = read.ok === false ? read.why : boardSummary(read);
            expect(words).toContain(keyName(tonic));
            const list = read.ok === false ? [] : read.notes.map(noteWords);
            for (const said of [words, ...list]) expect(said).not.toMatch(solfa);
            listed += list.length;
        }
        expect(listed, 'four of its keys are written on the stave, seven notes in each').toBe(28);
    });

    it('nor in what Ensemble says of its bells: made in C beside a tune in G, tried in G, and put back', () => {
        const arr = demoArrangement(), bells = arr.parts.find((p) => p.music.kind === 'pitch' && p.music.tonal === 'do')!;
        const tried = setTonic(arr, bells.id, tonalProposals(arr)[0].tonic);
        expect(tried.ok).toBe(true);
        if (tried.ok === false) return;
        const moved = tried.arr.parts.find((p) => p.id === bells.id)!;
        const words = (a: typeof arr, part: typeof bells) => [tonicLabel(part)!, tonalSaid(part)!, ...tonicChoices(a, part).map((c) => c.label), ...tonalProposals(a).map((o) => o.label), ...findingsOf(a).map((f) => f.message)];
        const before = words(arr, bells), after = words(tried.arr, moved);
        expect(before.slice(0, 5)).toEqual(['Key', 'in C', 'C, as it was made', 'G, as "Tune" has', 'Try "Bells" in G']);
        expect(before).toContain('Two keys: "Tune" is in G major; "Bells" is in C.');
        expect(after.slice(0, 2)).toEqual(['Key', 'in G here (made in C)']);
        for (const said of [...before, ...after]) expect(said).not.toMatch(/\bdo\b/i);
    });
});
