// Where each card's picture is, as the build serves it. Kept apart from the opener so that a test can
// check the map against the card sets without a page, and so that the opener's imports are plain.
//
// `?url` makes Vite emit the file and give its address (a picture over 4 KB would be a URL anyway; the
// suffix says it is always one, never a copy inside the script). The file is the 1024 px copy made by
// docs/brand/make-card-art.py from the card the owner supplied, or, for the stave cards, the card drawn by the app
// (src/notation/stave.ts) and saved by docs/brand/make-stave-cards.mjs.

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
import staffDo from '../teach/cards/staff-do.jpg?url';
import staffDoBare from '../teach/cards/staff-do-bare.jpg?url';
import staffRe from '../teach/cards/staff-re.jpg?url';
import staffReBare from '../teach/cards/staff-re-bare.jpg?url';
import staffMi from '../teach/cards/staff-mi.jpg?url';
import staffMiBare from '../teach/cards/staff-mi-bare.jpg?url';
import staffFa from '../teach/cards/staff-fa.jpg?url';
import staffFaBare from '../teach/cards/staff-fa-bare.jpg?url';
import staffSol from '../teach/cards/staff-sol.jpg?url';
import staffSolBare from '../teach/cards/staff-sol-bare.jpg?url';
import staffLa from '../teach/cards/staff-la.jpg?url';
import staffLaBare from '../teach/cards/staff-la-bare.jpg?url';
import staffTi from '../teach/cards/staff-ti.jpg?url';
import staffTiBare from '../teach/cards/staff-ti-bare.jpg?url';
import staffDoHigh from '../teach/cards/staff-do-high.jpg?url';
import staffDoHighBare from '../teach/cards/staff-do-high-bare.jpg?url';
import pitchDo from '../teach/cards/pitch-do.jpg?url';
import pitchRe from '../teach/cards/pitch-re.jpg?url';
import pitchMi from '../teach/cards/pitch-mi.jpg?url';
import pitchFa from '../teach/cards/pitch-fa.jpg?url';
import pitchSol from '../teach/cards/pitch-sol.jpg?url';
import pitchLa from '../teach/cards/pitch-la.jpg?url';
import pitchTi from '../teach/cards/pitch-ti.jpg?url';
import pitchDoHigh from '../teach/cards/pitch-do-high.jpg?url';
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
    'pitch-do': { url: pitchDo, mime: 'image/jpeg' },
    'pitch-re': { url: pitchRe, mime: 'image/jpeg' },
    'pitch-mi': { url: pitchMi, mime: 'image/jpeg' },
    'pitch-fa': { url: pitchFa, mime: 'image/jpeg' },
    'pitch-sol': { url: pitchSol, mime: 'image/jpeg' },
    'pitch-la': { url: pitchLa, mime: 'image/jpeg' },
    'pitch-ti': { url: pitchTi, mime: 'image/jpeg' },
    'pitch-do-high': { url: pitchDoHigh, mime: 'image/jpeg' },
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
    'staff-do': { url: staffDo, mime: 'image/jpeg' },
    'staff-do-bare': { url: staffDoBare, mime: 'image/jpeg' },
    'staff-re': { url: staffRe, mime: 'image/jpeg' },
    'staff-re-bare': { url: staffReBare, mime: 'image/jpeg' },
    'staff-mi': { url: staffMi, mime: 'image/jpeg' },
    'staff-mi-bare': { url: staffMiBare, mime: 'image/jpeg' },
    'staff-fa': { url: staffFa, mime: 'image/jpeg' },
    'staff-fa-bare': { url: staffFaBare, mime: 'image/jpeg' },
    'staff-sol': { url: staffSol, mime: 'image/jpeg' },
    'staff-sol-bare': { url: staffSolBare, mime: 'image/jpeg' },
    'staff-la': { url: staffLa, mime: 'image/jpeg' },
    'staff-la-bare': { url: staffLaBare, mime: 'image/jpeg' },
    'staff-ti': { url: staffTi, mime: 'image/jpeg' },
    'staff-ti-bare': { url: staffTiBare, mime: 'image/jpeg' },
    'staff-do-high': { url: staffDoHigh, mime: 'image/jpeg' },
    'staff-do-high-bare': { url: staffDoHighBare, mime: 'image/jpeg' },
};
