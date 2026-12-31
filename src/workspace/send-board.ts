// "Use in Ensemble": a board being made in Rhythm, Pitch or Notation, sent straight to the Ensemble page as a part.
//
// What goes is a copy of the board's music (src/teach/board-sent.ts says what waits, and where). The board is not
// changed and not saved by this, and it is not tied to the piece: changing the board later changes no piece. The
// Ensemble page is opened beside this one, in a tab of its own, so the board being made stays as it is here.
//
// All of it is done in the press itself, with nothing waited for: a browser opens a tab for a press, and may not for
// what comes a moment after one.

import type { BoardResource } from '../project/resources';
import { SENT_KEY, writeSent } from '../teach/board-sent';
import { ENSEMBLE, ENSEMBLE_TAB } from '../teach/place';

/** Whether a board went, and what to tell the teacher: that it has gone, or why it has not. */
export interface Sent { readonly ok: boolean; readonly says: string }

/**
 * Send a board's music to the Ensemble page.
 * `pictures`: how many pictures of the teacher's own are on the board, which do not go with its music.
 */
export function sendToEnsemble(resource: BoardResource, pictures: number): Sent {
    try {
        localStorage.setItem(SENT_KEY, writeSent({ resource, pictures, sent: new Date().toISOString() }));
    } catch {
        return { ok: false, says: 'Not sent: this device\'s storage is full or switched off. Save the board, and add it on the Ensemble page.' };
    }
    // The one tab, however many boards are sent from here: the one that Ensemble is in, if there is one.
    const tab = window.open(ENSEMBLE, ENSEMBLE_TAB);
    if (tab === null) return { ok: false, says: 'The browser stopped the Ensemble page from opening. Allow this site to open tabs, and press again.' };
    // A tab opened before is loaded again, and takes the board as it loads; some browsers leave it behind this one.
    try { tab.focus(); } catch { /* not ours to bring forward */ }
    return { ok: true, says: 'Sent to Ensemble, as a part. This board is not changed.' };
}
