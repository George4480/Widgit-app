// A part of a piece open on the page it was made on, and its way back (src/teach/part-open.ts): the text that carries it
// both ways is read as it was written, or refused in words with nothing taken; the piece knows its own part by more than an
// id; and that part alone is brought up to date.
import { describe, expect, it } from 'vitest';
import type { Arrangement, Part } from '../../src/music/arrangement';
import type { BoardResource } from '../../src/project/resources';
import { boardOf, digestOf } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { addPart, duplicatePart, removePart, renamePart, setVoice, updatePart, type Edit } from '../../src/teach/arrangement-edit';
import { writeSent } from '../../src/teach/board-sent';
import { OPEN_KEY, bringBack, cameBack, inPlaceOf, openedPart, partChanged, partOpened, readOpen, sentBack, writeOpen, type PartOpen } from '../../src/teach/part-open';
import { cardBoard } from '../e2e/support/boards';

const WHEN = '2026-12-28T21:30:00.000Z';
const BELLS = cardBoard('bells.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'Two bells' }).music;
const OTHER = cardBoard('bells.json', 'pitch', [['mi', 1], ['re', 1], ['do', 2]], { title: 'Two bells' }).music;
const THIRD = cardBoard('bells.json', 'pitch', [['la', 4]], { title: 'Two bells' }).music;
const FRUIT = cardBoard('fruit.json', 'rhythm', [['beet'], ['cherry']], { title: 'Two bells' }).music;

const done = (edit: Edit | null): Arrangement => {
    if (edit === null) throw new Error('no parts left');
    if (edit.ok === false) throw new Error(edit.why);
    return edit.arr;
};
const part = (arr: Arrangement, id: string): Part => arr.parts.find((p) => p.id === id)!;
const boardFor = (p: Part): BoardResource => { const b = boardOf(p); if (b.ok === false) throw new Error(b.why); return b.board; };
const opened = (arr: Arrangement, id: string): PartOpen => openedPart(arr, part(arr, id), boardFor(part(arr, id)))!;

const PIECE = done(duplicatePart(done(addPart(done(addPart(null, BELLS, { pieceId: 'piece-one', on: WHEN })), OTHER)), 'part-1'));

describe('a part on its way to the page it was made on, and back', () => {
    it('is read there as it was written: its board, and which part of which piece it is', () => {
        const open = opened(PIECE, 'part-1');
        expect(open).toEqual({ piece: 'piece-one', id: 'part-1', name: 'Two bells', was: [part(PIECE, 'part-1').from!.digest], board: BELLS, back: null, before: null, left: false });
        expect(readOpen(writeOpen(open))).toEqual({ ok: true, open });
        // On its way back it is the board as it is now, with the board it was before, and says when it was sent.
        const back = sentBack(open, OTHER, WHEN);
        expect(back).toEqual({ ...open, was: [digestOf(BELLS), digestOf(OTHER)], board: OTHER, back: WHEN, before: BELLS });
        expect(readOpen(writeOpen(back))).toEqual({ ok: true, open: back });
    });

    it('once the piece has been given it, it is on its way no more: taken, or left with what it was a change from', () => {
        const back = sentBack(opened(PIECE, 'part-1'), OTHER, WHEN);
        const taken = cameBack(back, true), left = cameBack(back, false);
        expect(taken).toEqual({ ...back, back: null, before: null, left: false });
        expect(left).toEqual({ ...back, back: null, before: BELLS, left: true });
        for (const open of [taken, left]) expect(readOpen(writeOpen(open))).toEqual({ ok: true, open });
        // Sent again: a change from what the piece took, or, where it took nothing, from what it has still.
        expect(sentBack(taken, BELLS, WHEN)).toMatchObject({ board: BELLS, before: OTHER, left: false });
        expect(sentBack(left, THIRD, WHEN)).toMatchObject({ board: THIRD, before: BELLS, left: false });
        // Sent twice with no answer between (the browser stopped the first on its way).
        expect(sentBack(back, THIRD, WHEN)).toMatchObject({ board: THIRD, before: BELLS });
    });

    it('waits under a name of its own', () => { expect(OPEN_KEY).toBe('seesong.make.part'); });

    it('a part that came from no board has none to be opened as', () => {
        expect(openedPart(PIECE, { ...part(PIECE, 'part-1'), from: null }, BELLS)).toBeNull();
    });

    it('text that is not that is refused in words, and nothing of it is taken', () => {
        const whyOf = (text: string): string => { const r = readOpen(text); return r.ok === false ? r.why : 'taken'; };
        const changed = (change: (raw: Record<string, any>) => void): string => {
            const raw = JSON.parse(writeOpen(opened(PIECE, 'part-1')));
            change(raw);
            return JSON.stringify(raw);
        };
        const not = 'What was opened is not a part of a piece.';
        for (const text of ['', 'hello', 'null', '[]', '{}', writeSent({ resource: BELLS, pictures: 0, sent: WHEN }), 'x'.repeat(1024 * 1024 + 1)]) expect(whyOf(text), text.slice(0, 30)).toBe(not);
        expect(whyOf(changed((raw) => { raw.format = 2; }))).toBe('The part was opened by another version of SeeSong than this page is.');
        expect(whyOf(changed((raw) => { raw.format = '1'; }))).toBe(not);
        expect(whyOf(changed((raw) => { raw.board.definition.tempo = 9999; }))).toMatch(/^The part's music cannot be used: .+\.$/);
        expect(whyOf(changed((raw) => { delete raw.board; }))).toMatch(/^The part's music cannot be used: /);
        // Everything it is known by is there, and is what it should be.
        for (const key of ['piece', 'id', 'name']) for (const value of [undefined, null, '', '  ', 7, 'x'.repeat(200)]) expect(whyOf(changed((raw) => { raw[key] = value; })), `${key}: ${value}`).toBe(not);
        for (const value of [undefined, '', 7, 'x'.repeat(200)]) expect(whyOf(changed((raw) => { raw.back = value; })), `back: ${value}`).toBe(not);
        for (const value of [undefined, [], 'sha256:', ['sha256:abc'], [3], [`sha256:${'0'.repeat(64)}`, null]]) expect(whyOf(changed((raw) => { raw.was = value; })), `was: ${value}`).toBe(not);
        for (const value of [undefined, null, 'yes', 1]) expect(whyOf(changed((raw) => { raw.left = value; })), `left: ${value}`).toBe(not);
        // The board it was before is a board as well, or there is none (null).
        for (const value of [undefined, {}, 'a board', { ...OTHER, set: 7 }]) expect(whyOf(changed((raw) => { raw.before = value; })), `before: ${JSON.stringify(value)?.slice(0, 20)}`).toMatch(/^The part's music cannot be used: .+\.$/);
        expect(whyOf(changed((raw) => { raw.before = OTHER; }))).toBe('taken');
        expect(whyOf(changed(() => {}))).toBe('taken');
    });
});

describe('the piece knows its own part', () => {
    it('by the piece, the part, and the board it was made from: a copy beside it is another part', () => {
        const open = opened(PIECE, 'part-1');
        expect(partOpened(PIECE, open)).toBe(part(PIECE, 'part-1'));
        expect(partOpened(PIECE, opened(PIECE, 'part-3'))).toBe(part(PIECE, 'part-3'));
        expect(partOpened({ ...PIECE, id: 'piece-two' }, open)).toBeNull();
        expect(partOpened(done(removePart(PIECE, 'part-1')), open)).toBeNull();
        expect(partOpened(null, open)).toBeNull();
    });

    it('not by its id alone: a part taken out can leave its id to another, and every example piece has the same one', () => {
        // The last part goes, and the next one added is given its id.
        const open = opened(PIECE, 'part-3');
        const again = done(addPart(done(removePart(PIECE, 'part-3')), OTHER));
        expect(again.parts.map((p) => p.id)).toEqual(['part-1', 'part-2', 'part-3']);
        expect(partOpened(again, open)).toBeNull();
        // An example piece begun again has the part as it was, and it is that part.
        const demo = demoArrangement(), bells = opened(demo, 'part-3');
        expect(partOpened(demoArrangement(), bells)?.name).toBe('Bells');
        expect(partOpened(done(updatePart(demo, 'part-3', OTHER)), bells)).toBeNull();
    });

    it('as each board it has been since it was opened: updated, taken back with Undo, and updated again', () => {
        const open = opened(PIECE, 'part-1');
        const once = sentBack(open, OTHER, WHEN);
        const updated = done(bringBack(PIECE, once));
        expect(partOpened(updated, once)).toBe(part(updated, 'part-1'));   // Update pressed again
        expect(partOpened(PIECE, once)).toBe(part(PIECE, 'part-1'));       // after Undo on the Ensemble page
        // Sent back as it was before, it is known by that already.
        expect(sentBack(once, BELLS, WHEN).was).toEqual(once.was);
        // Opened before that and never sent: the piece has moved on without it.
        expect(partOpened(updated, open)).toBeNull();
    });

    it('and is brought up to date itself: its music, and when that came; nothing else in the piece', () => {
        const next = done(bringBack(PIECE, sentBack(opened(PIECE, 'part-1'), OTHER, WHEN)));
        expect(next).toEqual(done(updatePart(PIECE, 'part-1', OTHER, WHEN, BELLS)));
        expect(part(next, 'part-1').music.definition.events).toEqual(OTHER.definition.events);
        expect(part(next, 'part-1').from).toMatchObject({ digest: digestOf(OTHER), on: WHEN });
        for (const id of ['part-2', 'part-3']) expect(part(next, id)).toBe(part(PIECE, id));
        // Come back as it went: no step. Not in the piece any more: nothing to update, and nothing is added.
        expect(done(bringBack(PIECE, sentBack(opened(PIECE, 'part-1'), BELLS, WHEN)))).toBe(PIECE);
        expect(bringBack(done(removePart(PIECE, 'part-1')), sentBack(opened(PIECE, 'part-1'), OTHER, WHEN))).toBeNull();
        expect(bringBack(null, sentBack(opened(PIECE, 'part-1'), OTHER, WHEN))).toBeNull();
    });

    it('with the board it was before: a sound chosen in the piece since is not put back by a board that never chose one', () => {
        // Opened, sent back with new music, and taken; then the piece gives it another sound, and it is changed and sent again.
        const once = sentBack(opened(PIECE, 'part-1'), OTHER, WHEN);
        const there = done(setVoice(done(bringBack(PIECE, once)), 'part-1', 'organ'));
        const again = sentBack(cameBack(once, true), THIRD, WHEN);
        expect(part(done(bringBack(there, again)), 'part-1')).toMatchObject({ sound: { voice: 'organ' }, from: { digest: digestOf(THIRD) } });
        // One chosen on the board is the newer choice.
        const chosen = sentBack(cameBack(once, true), { ...THIRD, sound: { ...THIRD.sound, sound: 'xylophone' } }, WHEN);
        expect(part(done(bringBack(there, chosen)), 'part-1').sound.voice).toBe('xylophone');
        // One chosen on a board that the piece could not take has still to come: it is no choice the piece has had.
        const refused = cameBack(sentBack(cameBack(once, true), { ...THIRD, sound: { ...THIRD.sound, sound: 'xylophone' } }, WHEN), false);
        expect(part(done(bringBack(there, sentBack(refused, refused.board, WHEN))), 'part-1').sound.voice).toBe('xylophone');
    });
});

describe('a part changed by another tab while it was open', () => {
    const open = opened(PIECE, 'part-1');
    const theirs = done(updatePart(PIECE, 'part-1', THIRD, WHEN));

    it('is the part still, as another board: told from one that has gone', () => {
        expect(partOpened(theirs, open)).toBeNull();
        expect(partChanged(theirs, open)).toBe(part(theirs, 'part-1'));
        // As it is known here it is not changed; and gone, or in another piece, there is none to be.
        expect(partChanged(PIECE, open)).toBeNull();
        expect(partChanged(done(removePart(theirs, 'part-1')), open)).toBeNull();
        expect(partChanged({ ...theirs, id: 'piece-two' }, open)).toBeNull();
        expect(partChanged(null, open)).toBeNull();
    });

    it('and one that was given its place in the piece is not it: of another kind, or under another name', () => {
        // Its id was given to a board of another kind, under the same name.
        const last = opened(PIECE, 'part-3'), without = done(removePart(PIECE, 'part-3'));
        const other = done(renamePart(done(addPart(without, FRUIT)), 'part-3', last.name));
        expect(part(other, 'part-3')).toMatchObject({ name: last.name, from: { set: 'rhythm' } });
        expect(partChanged(other, last)).toBeNull();
        expect(partChanged(done(renamePart(theirs, 'part-1', 'Another name')), open)).toBeNull();
        const { from: _, ...rest } = part(theirs, 'part-1');
        expect(partChanged({ ...theirs, parts: [{ ...rest, from: null }, ...theirs.parts.slice(1)] }, open)).toBeNull();
    });

    it('a tune on the stave too, which its part says is of the stave and its board of Notation', () => {
        const demo = demoArrangement(), tune = opened(demo, 'part-2');
        expect(tune.board.set).toBe('notation');
        const its = { ...tune.board, definition: { ...tune.board.definition, title: 'As it is now' } } as BoardResource;
        const changed = done(updatePart(demo, 'part-2', its));
        expect(partOpened(changed, tune)).toBeNull();
        expect(partChanged(changed, tune)?.name).toBe('Tune');
    });

    it('takes this board once the teacher says so, and no other time', () => {
        const back = sentBack(open, OTHER, WHEN);
        expect(bringBack(theirs, back)).toBeNull();
        const yes = inPlaceOf(open, partChanged(theirs, open)!);
        expect(yes).toEqual({ ...open, was: [digestOf(BELLS), digestOf(THIRD)] });
        expect(part(done(bringBack(theirs, sentBack(yes, OTHER, WHEN))), 'part-1').from).toMatchObject({ digest: digestOf(OTHER) });
        // A part known already is known once.
        expect(inPlaceOf(open, part(PIECE, 'part-1'))).toBe(open);
        expect(inPlaceOf(open, { ...part(PIECE, 'part-1'), from: null })).toBe(open);
    });
});
