import { clickMove, expect, openSetup, startGame, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
});

test('finds the blunder in the fool’s mate', async ({ page }) => {
  await page.goto('#/analisis');
  await page.locator('#review-pgn').fill('1. f3 e5 2. g4 Qh4# 0-1');
  await page.locator('#review-run').click();
  await expect(page.locator('#review-export')).toBeEnabled({ timeout: 30_000 });

  const g4 = page.locator('.move[data-ply="3"]');
  await expect(g4).toHaveClass(/cls-blunder/);
  await g4.click();
  await expect(page.locator('#review-class')).toContainText('Error grave');
  // La flecha muestra la jugada que había que hacer
  await expect(page.locator('#review-board line.arrow.best')).toHaveCount(1);
  await expect(page.locator('#review-summary')).toContainText('Precisión');
});

test('explains why a PGN cannot be read', async ({ page }) => {
  await page.goto('#/analisis');
  await page.locator('#review-pgn').fill('1. e4 e5 2. Ke3');
  await page.locator('#review-run').click();
  await expect(page.locator('#review-error')).toContainText('2. Ke3 no es legal');
  await page.locator('#review-pgn').fill('hola');
  await page.locator('#review-run').click();
  await expect(page.locator('#review-error')).toContainText('No encuentro ninguna jugada');
});

test('analyses the game just played', async ({ page }) => {
  await openSetup(page, '?rival=random');
  await startGame(page);
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(2, { timeout: 10_000 });
  await page.locator('#btn-review').click();
  await expect(page).toHaveURL(/#\/analisis/);
  await expect(page.locator('#review-moves .move:not(.empty)')).toHaveCount(2);
  await expect(page.locator('#review-export')).toBeEnabled({ timeout: 30_000 });
});
