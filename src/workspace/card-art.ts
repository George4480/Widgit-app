// Where each card's picture is, as the build serves it. Kept apart from the opener so that a test can
// check the map against the card sets without a page, and so that the opener's imports are plain.
//
// `?url` makes Vite emit the file and give its address (a picture over 4 KB would be a URL anyway; the
// suffix says it is always one, never a copy inside the script). The file is the 1024 px copy made by
// docs/brand/make-card-art.py from the card the owner supplied.

import bellDo from '../teach/cards/do.jpg?url';
import bellRe from '../teach/cards/re.jpg?url';
import bellMi from '../teach/cards/mi.jpg?url';
import bellFa from '../teach/cards/fa.jpg?url';
import bellSol from '../teach/cards/sol.jpg?url';
import bellLa from '../teach/cards/la.jpg?url';
import bellTi from '../teach/cards/ti.jpg?url';
import doHigh from '../teach/cards/do-high.jpg?url';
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
    do: { url: bellDo, mime: 'image/jpeg' },
    re: { url: bellRe, mime: 'image/jpeg' },
    mi: { url: bellMi, mime: 'image/jpeg' },
    fa: { url: bellFa, mime: 'image/jpeg' },
    sol: { url: bellSol, mime: 'image/jpeg' },
    la: { url: bellLa, mime: 'image/jpeg' },
    ti: { url: bellTi, mime: 'image/jpeg' },
    'do-high': { url: doHigh, mime: 'image/jpeg' },
};
