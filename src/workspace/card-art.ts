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
import sylTa from '../teach/cards/ta.jpg?url';
import sylTaDi from '../teach/cards/ta-di.jpg?url';
import sylTaKaDiMi from '../teach/cards/ta-ka-di-mi.jpg?url';
import sylTaKaDi from '../teach/cards/ta-ka-di.jpg?url';
import sylTaDiMi from '../teach/cards/ta-di-mi.jpg?url';
import sylTaMi from '../teach/cards/ta-mi.jpg?url';
import sylTaA from '../teach/cards/ta-a.jpg?url';
import sylTaAAA from '../teach/cards/ta-a-a-a.jpg?url';
import handDo from '../teach/cards/hand-do.jpg?url';
import handRe from '../teach/cards/hand-re.jpg?url';
import handMi from '../teach/cards/hand-mi.jpg?url';
import handFa from '../teach/cards/hand-fa.jpg?url';
import handLa from '../teach/cards/hand-la.jpg?url';
import handSol from '../teach/cards/hand-sol.jpg?url';
import handTi from '../teach/cards/hand-ti.jpg?url';
import handDoHigh from '../teach/cards/hand-do-high.jpg?url';
import handDoBare from '../teach/cards/hand-do-bare.jpg?url';
import handReBare from '../teach/cards/hand-re-bare.jpg?url';
import handMiBare from '../teach/cards/hand-mi-bare.jpg?url';
import handFaBare from '../teach/cards/hand-fa-bare.jpg?url';
import handSolBare from '../teach/cards/hand-sol-bare.jpg?url';
import handLaBare from '../teach/cards/hand-la-bare.jpg?url';
import handTiBare from '../teach/cards/hand-ti-bare.jpg?url';
import handDoHighBare from '../teach/cards/hand-do-high-bare.jpg?url';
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
    'hand-do-bare': { url: handDoBare, mime: 'image/jpeg' },
    'hand-re-bare': { url: handReBare, mime: 'image/jpeg' },
    'hand-mi-bare': { url: handMiBare, mime: 'image/jpeg' },
    'hand-fa-bare': { url: handFaBare, mime: 'image/jpeg' },
    'hand-sol-bare': { url: handSolBare, mime: 'image/jpeg' },
    'hand-la-bare': { url: handLaBare, mime: 'image/jpeg' },
    'hand-ti-bare': { url: handTiBare, mime: 'image/jpeg' },
    'hand-do-high-bare': { url: handDoHighBare, mime: 'image/jpeg' },
    'ta': { url: sylTa, mime: 'image/jpeg' },
    'ta-di': { url: sylTaDi, mime: 'image/jpeg' },
    'ta-ka-di-mi': { url: sylTaKaDiMi, mime: 'image/jpeg' },
    'ta-ka-di': { url: sylTaKaDi, mime: 'image/jpeg' },
    'ta-di-mi': { url: sylTaDiMi, mime: 'image/jpeg' },
    'ta-mi': { url: sylTaMi, mime: 'image/jpeg' },
    'ta-a': { url: sylTaA, mime: 'image/jpeg' },
    'ta-a-a-a': { url: sylTaAAA, mime: 'image/jpeg' },
    'hand-do': { url: handDo, mime: 'image/jpeg' },
    'hand-re': { url: handRe, mime: 'image/jpeg' },
    'hand-mi': { url: handMi, mime: 'image/jpeg' },
    'hand-fa': { url: handFa, mime: 'image/jpeg' },
    'hand-la': { url: handLa, mime: 'image/jpeg' },
    'hand-sol': { url: handSol, mime: 'image/jpeg' },
    'hand-ti': { url: handTi, mime: 'image/jpeg' },
    'hand-do-high': { url: handDoHigh, mime: 'image/jpeg' },
    do: { url: bellDo, mime: 'image/jpeg' },
    re: { url: bellRe, mime: 'image/jpeg' },
    mi: { url: bellMi, mime: 'image/jpeg' },
    fa: { url: bellFa, mime: 'image/jpeg' },
    sol: { url: bellSol, mime: 'image/jpeg' },
    la: { url: bellLa, mime: 'image/jpeg' },
    ti: { url: bellTi, mime: 'image/jpeg' },
    'do-high': { url: doHigh, mime: 'image/jpeg' },
};
