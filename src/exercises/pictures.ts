// The picture of a card in an activity: the card's file (src/workspace/card-art.ts), the hand sign without its word when
// the words are off, or a card drawn as it is needed (src/notation/stave.ts): a stave card, with or without its pitch
// and colour, or a pitch card.

import { CARD_FILES } from '../workspace/card-art';
import { drawGhostNote, drawPitchCard, drawStaveCard, type StaveNote } from '../notation/stave';
import { pictureId, type Look } from './model';

export interface PictureOptions {
    /** The hand signs' words and the stave notes' pitches. */
    readonly words: boolean;
    /** The stave notes in their bells' colours, with do on C. */
    readonly colour: boolean;
}

/** The drawn cards are drawn at this size: about twice the largest they are shown, so they are sharp on any screen. */
const DRAWN = 400;
const drawn = new Map<string, string>();
let font: Promise<unknown> | null = null;

/** Wait for the font the drawn cards are written in (once; a failure only means the browser's own font is used). */
export function picturesReady(): Promise<unknown> {
    font ??= document.fonts.load(`700 56px Andika`).catch(() => undefined);
    return font;
}

/** The address of a card's picture in a look. */
export function pictureOf(look: Look, id: string, options: PictureOptions): string {
    if (look === 'stave') return drawnCard(`stave:${id}:${options.colour}:${options.words}`, (ctx) => drawStaveCard(ctx, id as StaveNote, options, DRAWN));
    if (look === 'pitches') return drawnCard(`pitch:${id}`, (ctx) => drawPitchCard(ctx, id as StaveNote, DRAWN));
    const file = pictureId(look, id);
    const bare = `${file}-bare`;
    return (!options.words && Object.hasOwn(CARD_FILES, bare) ? CARD_FILES[bare] : CARD_FILES[file]).url;
}

/** A drawn card's address, drawing it the first time it is asked for. */
function drawnCard(key: string, draw: (ctx: CanvasRenderingContext2D) => void): string {
    let url = drawn.get(key);
    if (!url) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = DRAWN;
        draw(canvas.getContext('2d')!);
        url = canvas.toDataURL('image/png');
        drawn.set(key, url);
    }
    return url;
}

/**
 * One card of a tune answered wrongly: the right stave card with the pupil's own note drawn over it, see-through
 * (drawGhostNote), so the right melody and the pupil's can be seen together, each in its shape.
 */
export function answerOf(right: string, yours: string, options: PictureOptions): string {
    return drawnCard(`answer:${right}:${yours}:${JSON.stringify(options)}`, (ctx) => {
        drawStaveCard(ctx, right as StaveNote, options, DRAWN);
        drawGhostNote(ctx, yours as StaveNote, DRAWN);
    });
}
