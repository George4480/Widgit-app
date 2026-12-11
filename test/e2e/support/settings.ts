// The Result view's settings panel, for tests about something else.
//
// The panel and every drawer in it start shut, at every width: the Style button opens the panel as a
// short list, and a person opens one group at a time (a click on a drawer's row shuts the others).
// A test of a slider, a mode button or the round settings only needs the control to be in reach, so
// it calls `revealSettings` once the Result view is up, and the controls are in reach as they were
// when the page started with everything open.
//
// Setting a drawer's `open` flag is not a click on its row, so the "one at a time" rule does not
// apply and every drawer stays open. Tests about how the panel behaves for a person (c10-result.spec.ts)
// do not call this: they press the Style button and the rows, as a person does.
//
// The view shuts the panel when it is entered (showView), and not again when it is set up afresh by
// undo, redo or putting the pictures back, so what these open stays open through those.

import type { Page } from '@playwright/test';

/** Open the panel and every drawer. Call it once the Result view is showing. */
export async function revealSettings(page: Page): Promise<void> {
    await page.evaluate(() => {
        const panel = document.getElementById('visual-settings-details') as HTMLDetailsElement | null;
        if (!panel) return;
        panel.open = true;
        panel.querySelectorAll<HTMLDetailsElement>(':scope > details.drawer').forEach((drawer) => { drawer.open = true; });
    });
}

/**
 * Put the panel back as a person finds it: the panel and every drawer shut. For a test that built its
 * project with `buildProject`, which opens them for the controls it sets, and now wants the starting state.
 */
export async function shutSettings(page: Page): Promise<void> {
    await page.evaluate(() => {
        const panel = document.getElementById('visual-settings-details') as HTMLDetailsElement | null;
        if (!panel) return;
        panel.querySelectorAll<HTMLDetailsElement>(':scope > details.drawer').forEach((drawer) => { drawer.open = false; });
        panel.open = false;
    });
}
