import { clickMove, expect, startGame, test } from './fixtures';

test('ships a valid web app manifest', async ({ page, request }) => {
  await page.goto('#/motores');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(href!)).json();
  expect(manifest.short_name).toBe('KnightMind');
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
});

test('can be played offline once it has been visited', async ({ page, context }) => {
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
  await page.goto('#/jugar?rival=random');
  await expect(page.locator('#setup[open]')).toBeVisible();
  // Esperar a que el service worker termine de guardar la web
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  await context.setOffline(true);
  await page.goto('#/jugar?rival=random');
  await page.reload();
  await expect(page.locator('#setup[open]')).toBeVisible();
  await startGame(page);
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(2, { timeout: 10_000 });
  await context.setOffline(false);
});
