// Where each card's picture is, as the build serves it. Kept apart from the opener so that a test can
// check the map against the card sets without a page, and so that the opener's imports are plain.
//
// `?url` makes Vite emit the file and give its address (a picture over 4 KB would be a URL anyway; the
// suffix says it is always one, never a copy inside the script). The file is the 1024 px copy made by
// docs/brand/make-card-art.py from the card the owner supplied.

import avocado from '../teach/cards/avocado.jpg?url';
import beet from '../teach/cards/beet.jpg?url';
import cherry from '../teach/cards/cherry.jpg?url';
import pineapple from '../teach/cards/pineapple.jpg?url';
import shh from '../teach/cards/shh.jpg?url';

export interface CardFile {
    readonly url: string;
    readonly mime: 'image/jpeg';
}

/** The picture file of each card, by card id. */
export const CARD_FILES: Readonly<Record<string, CardFile>> = {
    beet: { url: beet, mime: 'image/jpeg' },
    cherry: { url: cherry, mime: 'image/jpeg' },
    pineapple: { url: pineapple, mime: 'image/jpeg' },
    avocado: { url: avocado, mime: 'image/jpeg' },
    shh: { url: shh, mime: 'image/jpeg' },
};
