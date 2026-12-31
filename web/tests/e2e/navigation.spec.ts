import { expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  // Sin intro: se marca como vista antes de cargar
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
});

test('home shows the live game and the tournament standings', async ({ page }) => {
  await page.goto('#/');
  await expect(page.locator('.hero-title')).toBeVisible();
  await expect(page.locator('#live-players')).toContainText('Elo');
  await expect(page.locator('#view-home .standings tbody tr')).toHaveCount(10);
  // La partida en directo avanza
  await expect(page.locator('#live-moves')).not.toBeEmpty({ timeout: 15_000 });
});

test('engine index and detail pages', async ({ page }) => {
  await page.goto('#/motores');
  await expect(page.locator('#view-engines .st-name')).toHaveCount(10);
  await page.locator('#view-engines .st-name', { hasText: 'Alpha-Beta' }).click();
  await expect(page).toHaveURL(/#\/motores\/alphabeta/);
  await expect(page.locator('.engine-title')).toHaveText('Alpha-Beta');
});

test('the main call to action opens a new game', async ({ page }) => {
  await page.goto('#/');
  await page.getByRole('link', { name: /Jugar ahora/ }).click();
  await expect(page).toHaveURL(/#\/jugar/);
  await expect(page.locator('#setup[open]')).toBeVisible();
});

test('AlphaZero pseudocode fits a narrow mobile screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('#/motores/alphazero');
  const algorithm = page.locator('.algo');
  await expect(algorithm).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await algorithm.evaluate(el => el.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
});

test('no horizontal overflow on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const engines = ['random', 'greedy', 'policy', 'minimax', 'mcts', 'alphazero', 'pns', 'alphabeta', 'evolved', 'nnue'];
  for (const route of ['#/', '#/motores', ...engines.map((id) => `#/motores/${id}`), '#/jugar', '#/analisis', '#/puzles']) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, route).toBeLessThanOrEqual(0);
  }
});
