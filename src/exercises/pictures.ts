// The picture of a card in an activity: the card's file (src/workspace/card-art.ts), the hand sign without its word when
// the words are off, or a stave card drawn as it is needed (src/notation/stave.ts), with or without its colour and word.

import { CARD_FILES } from '../workspace/card-art';
import { drawStaveCard, type StaveNote } from '../notation/stave';
import { pictureId, type Look } from './model';

export interface PictureOptions {
    readonly words: boolean;
    readonly colour: boolean;
}

/** The stave cards are drawn at this size: about twice the largest they are shown, so they are sharp on any screen. */
const DRAWN = 400;
const drawn = new Map<string, string>();
let font: Promise<unknown> | null = null;

/** Wait for the font a stave card's word is written in (once; a failure only means the browser's own font is used). */
export function picturesReady(): Promise<unknown> {
    font ??= document.fonts.load(`700 56px Andika`).catch(() => undefined);
    return font;
}

/** The address of a card's picture in a look. */
export function pictureOf(look: Look, id: string, options: PictureOptions): string {
    if (look === 'stave') {
        const key = `${id}:${options.colour}:${options.words}`;
        let url = drawn.get(key);
        if (!url) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = DRAWN;
            drawStaveCard(canvas.getContext('2d')!, id as StaveNote, options, DRAWN);
            url = canvas.toDataURL('image/png');
            drawn.set(key, url);
        }
        return url;
    }
    const file = pictureId(look, id);
    const bare = `${file}-bare`;
    return (!options.words && Object.hasOwn(CARD_FILES, bare) ? CARD_FILES[bare] : CARD_FILES[file]).url;
}
