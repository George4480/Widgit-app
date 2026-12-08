import { test, expect } from './support/test';

test('the app starts on the upload step @smoke', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/See Song/);
    await expect(page.locator('#upload-view')).toBeVisible();
    await expect(page.locator('#generate-button')).toBeDisabled();
    expect(await page.evaluate(() => typeof (window as any).__seesong)).toBe('object');
});
