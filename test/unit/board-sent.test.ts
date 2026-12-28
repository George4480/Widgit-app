// A board sent from a Create page straight to the Ensemble page (src/teach/board-sent.ts): what waits on the device
// is the board's music, as a saved board's file would give it; and text that is not that is refused in words, with
// nothing taken in part.
import { describe, expect, it } from 'vitest';
import { SENT_MOST, readSent, writeSent } from '../../src/teach/board-sent';
import { addPart } from '../../src/teach/arrangement-edit';
import { RELEASE_TUNE, cardBoard, staveBoard } from '../e2e/support/boards';

const DRUM = cardBoard('drum.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board', instrument: 'drum' });
const BELLS = cardBoard('bells.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board', tonic: 62 });
const TUNE = staveBoard('tune.json', RELEASE_TUNE);
const WHEN = '2026-12-28T12:00:00.000Z';

describe('a board that is sent is read back as it was', () => {
    for (const [name, board] of [['a rhythm', DRUM], ['bells, with their key', BELLS], ['a tune on the stave, with how its notes are shown', TUNE]] as const) {
        it(`${name}: the same music, the count of its own pictures, and when it was sent`, () => {
            const read = readSent(writeSent({ resource: board.music, pictures: 2, sent: WHEN }));
            expect(read).toEqual({ ok: true, resource: board.music, pictures: 2, sent: WHEN });
        });
    }

    it('what is read makes the same part as the board\'s saved file would, but for the file\'s name', () => {
        const read = readSent(writeSent({ resource: DRUM.music, pictures: 0, sent: WHEN }));
        if (read.ok === false) throw new Error(read.why);
        const sent = addPart(null, read.resource, { on: WHEN, pieceId: 'p' }), filed = addPart(null, DRUM.music, { on: WHEN, pieceId: 'p', file: 'drum.json' });
        if (sent.ok === false || filed.ok === false) throw new Error('not added');
        const { from: fromSent, name: nameSent, ...restSent } = sent.arr.parts[0];
        const { from: fromFiled, name: nameFiled, ...restFiled } = filed.arr.parts[0];
        expect(restSent).toEqual(restFiled);
        expect(fromSent).toEqual({ ...fromFiled, file: undefined });
        expect(fromSent.file).toBeUndefined();
        // Named for the cards it is made of, where there is no file to name it from.
        expect([nameSent, nameFiled]).toEqual(['Syllables', 'drum']);
    });

    it('the text is one line of what it says it is, and nothing but the music, the count and the time', () => {
        const text = writeSent({ resource: DRUM.music, pictures: 0, sent: WHEN });
        expect(text).not.toContain('\n');
        expect(Object.keys(JSON.parse(text))).toEqual(['file', 'format', 'sent', 'pictures', 'resource']);
        expect(JSON.parse(text)).toMatchObject({ file: 'seesong-board-sent', format: 1 });
    });
});

describe('text that is not a board that was sent is refused in words, and nothing of it is taken', () => {
    const whyOf = (text: string) => { const r = readSent(text); return r.ok === false ? r.why : 'taken'; };
    const changed = (change: (raw: Record<string, unknown>) => void): string => {
        const raw = JSON.parse(writeSent({ resource: DRUM.music, pictures: 1, sent: WHEN })) as Record<string, unknown>;
        change(raw);
        return JSON.stringify(raw);
    };

    it('not this kind of text at all', () => {
        for (const text of ['', 'hello', '[]', '{}', JSON.stringify({ file: 'seesong-piece', format: 1 }), DRUM.text]) expect(whyOf(text), text.slice(0, 20)).toBe('It is not a board sent from a Create page.');
    });

    it('a kind this version does not read: newer, or not said', () => {
        expect(whyOf(changed((raw) => { raw.format = 2; }))).toBe('It was sent by a newer version of SeeSong than this page is. Load both pages again, and send the board once more.');
        for (const format of [undefined, '1', 0, 1.5]) expect(whyOf(changed((raw) => { raw.format = format; })), String(format)).toBe('It does not say which kind of board it is.');
    });

    it('music that cannot be used, said as the project\'s own reader says it', () => {
        expect(whyOf(changed((raw) => { delete raw.resource; }))).toBe('Its music cannot be used: it is not a record.');
        expect(whyOf(changed((raw) => { (raw.resource as { kind: string }).kind = 'song'; }))).toBe('Its music cannot be used: it is neither a rhythm nor a tune.');
        expect(whyOf(changed((raw) => { (raw.resource as { set: string }).set = 'pitch'; }))).toBe('Its music cannot be used: its music is a rhythm, but it was made from cards for a tune.');
        expect(whyOf(changed((raw) => { (raw.resource as { definition: { events: unknown } }).definition.events = 'none'; }))).toMatch(/^Its music cannot be used: its music is not valid \(.+\)\.$/);
    });

    it('no time it was sent, or one that is not a time', () => {
        for (const sent of [undefined, 12, 'yesterday']) expect(whyOf(changed((raw) => { raw.sent = sent; })), String(sent)).toBe('It does not say when it was sent.');
    });

    it('a count of pictures that is not a count is none: it says nothing of the music', () => {
        for (const pictures of [undefined, -1, 1.5, 'two']) {
            const read = readSent(changed((raw) => { raw.pictures = pictures; }));
            expect(read.ok === true && read.pictures, String(pictures)).toBe(0);
        }
    });

    it('too long to be a board\'s music', () => {
        expect(whyOf(`${' '.repeat(SENT_MOST)}${writeSent({ resource: DRUM.music, pictures: 0, sent: WHEN })}`)).toBe('It is too large to be a board\'s music.');
    });
});
