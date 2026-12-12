// The Result view's settings panel, for tests about something else.
//
// The settings are one drop-down and the group chosen from it. The panel and every group start shut, at every width:
// the Style button opens the panel as the drop-down's list of nine groups, and a person chooses one, which shows under
// the drop-down's face. A test of a slider, a mode button or the round settings only needs the control to be in reach,
// so it calls `revealSettings` once the Result view is up, and the controls are in reach as they were when the page
// started with everything open.
//
// Setting a drawer's `open` flag is not choosing it from the list, so the "one at a time" rule does not apply and every
// group stays open. Tests about how the panel behaves for a person (c10-result.spec.ts) do not call this: they press the
// Style button, the face and the rows of the list, as a person does.
//
// `data-picking` on the panel says the list is showing, and while it does the groups step aside. The page folds the list
// away itself when a drawer opens (on the drawer's `toggle` event), but that event arrives a moment after the flag is
// set, so these clear and set the attribute in the same step, and a test can look at once.
//
// The view shuts the panel when it is entered (showView), and not again when it is set up afresh by undo, redo or
// putting the pictures back, so what these open stays open through those.

import type { Page } from '@playwright/test';

/** Open the panel and every group, with the list folded away. Call it once the Result view is showing. */
export async function revealSettings(page: Page): Promise<void> {
    await page.evaluate(() => {
        const panel = document.getElementById('visual-settings-details') as HTMLDetailsElement | null;
        if (!panel) return;
        panel.open = true;
        panel.removeAttribute('data-picking');
        panel.querySelectorAll<HTMLDetailsElement>(':scope > details.drawer').forEach((drawer) => { drawer.open = true; });
    });
}

/**
 * Put the panel back as a person finds it: the panel and every group shut, with the list ready. For a test that built its
 * project with `buildProject`, which opens them for the controls it sets, and now wants the starting state.
 */
export async function shutSettings(page: Page): Promise<void> {
    await page.evaluate(() => {
        const panel = document.getElementById('visual-settings-details') as HTMLDetailsElement | null;
        if (!panel) return;
        panel.querySelectorAll<HTMLDetailsElement>(':scope > details.drawer').forEach((drawer) => { drawer.open = false; });
        panel.open = false;
        panel.setAttribute('data-picking', '');
    });
}
