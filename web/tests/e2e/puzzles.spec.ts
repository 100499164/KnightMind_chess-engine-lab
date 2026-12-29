import type { Page } from '@playwright/test';
import data from '../../src/data/puzzles.json' with { type: 'json' };
import { emptyStats, pickPuzzle, type Puzzle } from '../../src/game/puzzles';
import { expect, test } from './fixtures';

const puzzles = data.puzzles as Puzzle[];
const index = (sq: string) => (Number(sq[1]) - 1) * 8 + 'abcdefgh'.indexOf(sq[0]);
const square = (page: Page, sq: string) => page.locator(`#puzzle-board .square[data-square="${index(sq)}"]`);

test.beforeEach(async ({ page }) => {
  // Azar fijo: el primer problema es el más cercano a la puntuación inicial
  await page.addInitScript(() => {
    sessionStorage.setItem('intro-seen', '1');
    Math.random = () => 0;
  });
});

const first = pickPuzzle(puzzles, emptyStats(), 'all', 'normal', null, () => 0)!;

test('solves a puzzle by clicking and the rating goes up', async ({ page }) => {
  await page.goto('#/puzles');
  await expect(page.locator('#puzzle-info')).toContainText(`${first.id}`);
  await expect(page.locator('#puzzle-rating')).toHaveText('1000');
  for (let i = 1; i < first.moves.length; i += 2) {
    await expect(page.locator('#puzzle-title')).toContainText('Te toca');
    const uci = first.moves[i];
    await square(page, uci.slice(0, 2)).click();
    await square(page, uci.slice(2, 4)).click();
    if (uci.length > 4) await page.locator('.promotion-choice').nth('qnrb'.indexOf(uci[4])).dispatchEvent('pointerdown');
  }
  await expect(page.locator('#puzzle-title')).toContainText('Resuelto');
  await expect(page.locator('#puzzle-delta')).toHaveClass(/up/);
  await expect(page.locator('#puzzle-streak')).toHaveText('1');
  await expect(page.locator('#puzzle-info')).toContainText('dificultad');
  // La puntuación se guarda en el navegador
  await page.reload();
  await expect(page.locator('#puzzle-streak')).toHaveText('1');
});

test('a wrong move counts as a failure', async ({ page }) => {
  await page.goto('#/puzles');
  await expect(page.locator('#puzzle-title')).toContainText('Te toca');
  const uci = first.moves[1];
  await square(page, uci.slice(0, 2)).click();
  const wrong = page.locator(`#puzzle-board .square.target:not([data-square="${index(uci.slice(2, 4))}"]), #puzzle-board .square.target-capture:not([data-square="${index(uci.slice(2, 4))}"])`);
  test.skip((await wrong.count()) === 0, 'the solution piece has no other move');
  await wrong.first().click();
  await expect(page.locator('#puzzle-title')).toHaveText('No es esa');
  await expect(page.locator('#puzzle-delta')).toHaveClass(/down/);
  await expect(page.locator('#puzzle-streak')).toHaveText('0');
  // Después se puede ver la solución y pasar al siguiente
  await page.locator('#puzzle-solution').click();
  await expect(page.locator('#puzzle-title')).toHaveText('Solución');
  await page.locator('#puzzle-next').click();
  await expect(page.locator('#puzzle-info')).not.toContainText(`n.º ${first.id} `);
});

test('filters by theme', async ({ page }) => {
  await page.goto('#/puzles');
  await expect(page.locator('#puzzle-title')).toContainText('Te toca');
  await page.locator('#puzzle-theme').selectOption('mate');
  await expect(page.locator('#puzzle-title')).toContainText('Te toca');
  await page.locator('#puzzle-solution').click();
  await expect(page.locator('#puzzle-info .theme-tag', { hasText: 'Mate' })).toHaveCount(1);
});
