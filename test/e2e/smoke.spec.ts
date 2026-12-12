import { test, expect } from './support/test';
import { APP_PATH } from './support/app';

test('the app starts on the upload step @smoke', async ({ page }) => {
    await page.goto(APP_PATH);
    await expect(page).toHaveTitle(/See Song/);
    await expect(page.locator('#upload-view')).toBeVisible();
    await expect(page.locator('#generate-button')).toBeDisabled();
    expect(await page.evaluate(() => typeof (window as any).__seesong)).toBe('object');
});
