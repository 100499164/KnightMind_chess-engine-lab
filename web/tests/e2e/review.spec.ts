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
  await expect(page.locator('#review-comment')).toContainText('Permite mate en 1');
  // La flecha muestra la jugada que había que hacer
  await expect(page.locator('#review-board line.arrow.best')).toHaveCount(1);
  await expect(page.locator('#review-summary')).toContainText('Precisión');
});

test('the opera game: opening, brilliant sacrifice, key moments and the engine line', async ({ page }) => {
  await page.goto('#/analisis');
  await page.locator('#review-sample').click();
  await expect(page.locator('#review-export')).toBeEnabled({ timeout: 60_000 });
  await expect(page.locator('#review-opening')).toContainText('Philidor');
  // La primera jugada es teoría
  await page.locator('.move[data-ply="1"]').click();
  await expect(page.locator('#review-class')).toContainText('Teoría');
  await expect(page.locator('#review-comment')).toContainText('Philidor');
  // El sacrificio de dama de Morphy (16. Qb8+) es brillante y su distintivo aparece en el tablero
  await page.locator('.move[data-ply="31"]').click();
  await expect(page.locator('#review-class')).toContainText('Brillante');
  await expect(page.locator('#review-comment')).toContainText('Sacrifica la dama');
  await expect(page.locator('#review-board .board-badge .cls-brilliant')).toHaveCount(1);
  // La línea del motor se reproduce en el tablero y se puede volver a la partida
  await page.locator('#review-line').click();
  await expect(page.locator('#review-line-moves .line-move.current')).toHaveText('Rd8#', { timeout: 5_000 });
  await page.locator('#review-line').click();
  await expect(page.locator('#review-line-moves')).toBeHidden();
  // Los momentos clave saltan entre jugadas destacadas
  await page.locator('.move[data-ply="1"]').click();
  await page.locator('[data-key="next"]').click();
  await expect(page.locator('#review-moves .move.current .cls-icon')).toHaveCount(1);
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
