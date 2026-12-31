// The name of the tab that the Ensemble page is in. A board sent from a Create page goes to the tab of that name
// (send-board.ts), and not to one more tab for each board.
//
// A tab keeps its name whatever page comes into it next. Edit opens a part's own page in Ensemble's tab: were the tab
// Ensemble's still, the next board sent from another tab would put Ensemble in that page's place, and what had been changed
// there would be gone. So the name is Ensemble's only while Ensemble is in the tab. The page that leaves cannot see to
// that: a name given up as a page goes is there again in the next. It is the page that comes that gives it up.

import { ENSEMBLE_TAB } from '../teach/place';

/** Done as the page starts, and again when it is come back to as it was left, for its script does not run again then. */
function asItComes(act: () => void): void {
    act();
    window.addEventListener('pageshow', act);
}

/** The Ensemble page is in this tab: a board that is sent comes here. */
export const takeEnsembleTab = (): void => asItComes(() => { window.name = ENSEMBLE_TAB; });

/** A page with work of its own is in this tab: a board that is sent gets another. */
export const leaveEnsembleTab = (): void => asItComes(() => { if (window.name === ENSEMBLE_TAB) window.name = ''; });
