// A file dropped on the page (slice A, review follow-up). The app takes a file dropped on
// its drop zone and, on a project's stages, offers it as the project's board. A file
// dropped anywhere else would be opened by the browser in this tab, leaving the app and
// the open project for the file, so every drag that carries files is cancelled unless a
// part of the page took it. What a drop does where it is taken is in reopen.spec.ts.

import { test, expect } from './support/test';
import { dragOutcome, openApp } from './support/app';

const PDF = { name: 'board.pdf', mimeType: 'application/pdf' };

test.describe('@C02 a file dropped outside the places that take it does not leave the app', () => {
    // The app bar, the Upload view away from its drop zone, and the page itself (which is where
    // the overlays that cover the stages sit): none takes a file, and none may let the browser open it.
    for (const [where, selector] of [
        ['the app bar', 'header.app-bar'],
        ['the Upload view away from its drop zone', '#upload-view'],
        ['the page', 'body'],
    ] as const) {
        test(`on ${where}`, { tag: ['@KD60'] }, async ({ page }) => {
            await openApp(page);
            expect(await dragOutcome(page, selector, { files: [PDF] })).toEqual({ over: true, drop: true });
        });
    }

    test('a drag that carries no file (a step dragged in the Order strip, selected text) is left to the page', async ({ page }) => {
        await openApp(page);
        expect(await dragOutcome(page, 'body', { text: 'a step' })).toEqual({ over: false, drop: false });
    });
});
