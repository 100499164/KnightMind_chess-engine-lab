import { expect, test } from './fixtures';

test.describe('intro', () => {
  test('plays on the first visit and can be skipped and replayed', async ({ page }) => {
    await page.goto('#/');
    const intro = page.locator('.intro');
    await expect(intro).toBeVisible();
    await expect(page.locator('.intro-caption.active')).toContainText('C++');

    await page.locator('.intro-skip').click();
    await expect(intro).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveClass(/intro-on/);

    await page.locator('#replay-intro').click();
    await expect(intro).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(intro).toHaveCount(0);
  });

  test('is shown only once per session', async ({ page }) => {
    await page.goto('#/');
    await page.locator('.intro-skip').click();
    await page.reload();
    await expect(page.locator('.hero-title')).toBeVisible();
    await expect(page.locator('.intro')).toHaveCount(0);
  });

  test('is not shown when entering through the game', async ({ page }) => {
    await page.goto('#/jugar');
    await expect(page.locator('#setup[open]')).toBeVisible();
    await expect(page.locator('.intro')).toHaveCount(0);
  });

  test('is left out with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('#/');
    await expect(page.locator('.hero-title')).toBeVisible();
    await expect(page.locator('.intro')).toHaveCount(0);
  });
});
