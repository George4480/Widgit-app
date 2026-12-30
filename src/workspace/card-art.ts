// Where each card's picture is, as the build serves it. Kept apart from the opener so that a test can
// check the map against the card sets without a page, and so that the opener's imports are plain.
//
// `?url` makes Vite emit the file and give its address (a picture over 4 KB would be a URL anyway; the
// suffix says it is always one, never a copy inside the script). The file is the 1024 px copy made by
// docs/brand/make-card-art.py from the card the owner supplied; or, for the fruit cards, that card without the fruit's
// name (docs/brand/make-fruit-cards.py); or, for the stave cards, the card drawn by the app (src/notation/stave.ts) and
// saved by docs/brand/make-stave-cards.mjs.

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
import staffC4 from '../teach/cards/staff-c4.jpg?url';
import staffC4Bare from '../teach/cards/staff-c4-bare.jpg?url';
import staffD4 from '../teach/cards/staff-d4.jpg?url';
import staffD4Bare from '../teach/cards/staff-d4-bare.jpg?url';
import staffE4 from '../teach/cards/staff-e4.jpg?url';
import staffE4Bare from '../teach/cards/staff-e4-bare.jpg?url';
import staffF4 from '../teach/cards/staff-f4.jpg?url';
import staffF4Bare from '../teach/cards/staff-f4-bare.jpg?url';
import staffG4 from '../teach/cards/staff-g4.jpg?url';
import staffG4Bare from '../teach/cards/staff-g4-bare.jpg?url';
import staffA4 from '../teach/cards/staff-a4.jpg?url';
import staffA4Bare from '../teach/cards/staff-a4-bare.jpg?url';
import staffB4 from '../teach/cards/staff-b4.jpg?url';
import staffB4Bare from '../teach/cards/staff-b4-bare.jpg?url';
import staffC5 from '../teach/cards/staff-c5.jpg?url';
import staffC5Bare from '../teach/cards/staff-c5-bare.jpg?url';
import pitchC4 from '../teach/cards/pitch-c4.jpg?url';
import pitchD4 from '../teach/cards/pitch-d4.jpg?url';
import pitchE4 from '../teach/cards/pitch-e4.jpg?url';
import pitchF4 from '../teach/cards/pitch-f4.jpg?url';
import pitchG4 from '../teach/cards/pitch-g4.jpg?url';
import pitchA4 from '../teach/cards/pitch-a4.jpg?url';
import pitchB4 from '../teach/cards/pitch-b4.jpg?url';
import pitchC5 from '../teach/cards/pitch-c5.jpg?url';
import avocado from '../teach/cards/avocado.jpg?url';
import avocadoBare from '../teach/cards/avocado-bare.jpg?url';
import beet from '../teach/cards/beet.jpg?url';
import beetBare from '../teach/cards/beet-bare.jpg?url';
import cherry from '../teach/cards/cherry.jpg?url';
import cherryBare from '../teach/cards/cherry-bare.jpg?url';
import pineapple from '../teach/cards/pineapple.jpg?url';
import pineappleBare from '../teach/cards/pineapple-bare.jpg?url';
import shh from '../teach/cards/shh.jpg?url';
import shhBare from '../teach/cards/shh-bare.jpg?url';
import earlierAvocado from '../teach/cards/earlier/avocado.jpg?url';
import earlierBeet from '../teach/cards/earlier/beet.jpg?url';
import earlierCherry from '../teach/cards/earlier/cherry.jpg?url';
import earlierPineapple from '../teach/cards/earlier/pineapple.jpg?url';

export interface CardFile {
    readonly url: string;
    readonly mime: 'image/jpeg';
}

/** The picture file of each card, by card id. */
export const CARD_FILES: Readonly<Record<string, CardFile>> = {
    'pitch-c4': { url: pitchC4, mime: 'image/jpeg' },
    'pitch-d4': { url: pitchD4, mime: 'image/jpeg' },
    'pitch-e4': { url: pitchE4, mime: 'image/jpeg' },
    'pitch-f4': { url: pitchF4, mime: 'image/jpeg' },
    'pitch-g4': { url: pitchG4, mime: 'image/jpeg' },
    'pitch-a4': { url: pitchA4, mime: 'image/jpeg' },
    'pitch-b4': { url: pitchB4, mime: 'image/jpeg' },
    'pitch-c5': { url: pitchC5, mime: 'image/jpeg' },
    beet: { url: beet, mime: 'image/jpeg' },
    cherry: { url: cherry, mime: 'image/jpeg' },
    pineapple: { url: pineapple, mime: 'image/jpeg' },
    avocado: { url: avocado, mime: 'image/jpeg' },
    shh: { url: shh, mime: 'image/jpeg' },
    'beet-bare': { url: beetBare, mime: 'image/jpeg' },
    'cherry-bare': { url: cherryBare, mime: 'image/jpeg' },
    'pineapple-bare': { url: pineappleBare, mime: 'image/jpeg' },
    'avocado-bare': { url: avocadoBare, mime: 'image/jpeg' },
    'shh-bare': { url: shhBare, mime: 'image/jpeg' },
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
    'staff-c4': { url: staffC4, mime: 'image/jpeg' },
    'staff-c4-bare': { url: staffC4Bare, mime: 'image/jpeg' },
    'staff-d4': { url: staffD4, mime: 'image/jpeg' },
    'staff-d4-bare': { url: staffD4Bare, mime: 'image/jpeg' },
    'staff-e4': { url: staffE4, mime: 'image/jpeg' },
    'staff-e4-bare': { url: staffE4Bare, mime: 'image/jpeg' },
    'staff-f4': { url: staffF4, mime: 'image/jpeg' },
    'staff-f4-bare': { url: staffF4Bare, mime: 'image/jpeg' },
    'staff-g4': { url: staffG4, mime: 'image/jpeg' },
    'staff-g4-bare': { url: staffG4Bare, mime: 'image/jpeg' },
    'staff-a4': { url: staffA4, mime: 'image/jpeg' },
    'staff-a4-bare': { url: staffA4Bare, mime: 'image/jpeg' },
    'staff-b4': { url: staffB4, mime: 'image/jpeg' },
    'staff-b4-bare': { url: staffB4Bare, mime: 'image/jpeg' },
    'staff-c5': { url: staffC5, mime: 'image/jpeg' },
    'staff-c5-bare': { url: staffC5Bare, mime: 'image/jpeg' },
};

/**
 * The picture a card had before the one it has now, small: 128 px square, only to tell what a tile of a board made then
 * is (card-pictures.ts, learnByLook). Until 29 December 2026 a fruit card had the fruit's name on it. When a card is
 * given another picture, its earlier one comes here (whole, at 1024 px, for a card that is held: docs/brand/README.md);
 * without it the card makes no sound in a video made of a board saved before.
 */
export const EARLIER_PICTURES: Readonly<Record<string, string>> = { avocado: earlierAvocado, beet: earlierBeet, cherry: earlierCherry, pineapple: earlierPineapple };
