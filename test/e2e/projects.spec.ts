// Every reference project builds through the UI, from the generated boards and
// songs, and ends where a teacher would be: the Result view (karaoke) or the
// Define view (board mode). buildProject checks each step as it goes.

import { test, expect } from './support/test';
import { hook } from './support/app';
import { buildProject, expandOrder, loadSpec, specNames } from './support/project';

test.describe('@fixtures reference projects', () => {
    for (const name of specNames()) {
        test(`${name} builds through the UI`, async ({ page }) => {
            const spec = await buildProject(page, loadSpec(name));
            const view = await hook(page, 'getView');
            expect(view.title).toBe(spec.title);
            if (spec.mode === 'board') {
                expect(view).toMatchObject({ view: 'define-symbols-view', mode: 'board' });
                expect((await hook(page, 'getPages'))[0].tiles.length).toBe(spec.boardTiles!.length);
                return;
            }
            expect(view).toMatchObject({ view: 'result-view', mode: 'karaoke' });
            expect((await hook(page, 'getOrder')).count).toBe(expandOrder(spec.order!).length);
            const preview = await hook(page, 'getPreview');
            expect(preview.canvas).toEqual({ w: 640, h: 360 });
            expect(preview.tiles).toBe(expandOrder(spec.order!).length);
        });
    }
});
