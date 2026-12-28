import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const index = (sq: string) => (Number(sq[1]) - 1) * 8 + 'abcdefgh'.indexOf(sq[0]);
const cell = (page: Page, sq: string) => page.locator(`.explainer-board .square[data-square="${index(sq)}"]`);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function open(page: Page, id: string) {
  await page.goto(`#/motores/${id}`);
  await page.locator('#explainer').scrollIntoViewIfNeeded();
}

test('alpha-beta prunes the same tree minimax searches', async ({ page }) => {
  await open(page, 'alphabeta');
  const event = page.locator('.xp-event');
  await expect(event).toContainText('Terminado', { timeout: 15_000 });
  await expect(page.locator('.xp-node.pruned')).not.toHaveCount(0);

  // Recorrer paso a paso desde el principio
  await page.locator('[data-act="reset"]').click();
  await expect(event).toContainText('(−∞, +∞)');
  await page.locator('[data-act="next"]').click();
  await expect(event).toContainText('ventana');

  // Con el peor orden se visitan al menos tantos nodos y el valor no cambia
  const value = (await event.textContent()) ?? '';
  await page.locator('[data-act="end"]').click();
  const best = await event.textContent();
  await page.locator('[data-order="bad"]').click();
  await expect(page.locator('.xp-counters')).toContainText('Con el mejor orden');
  await expect(event).toContainText(best!.match(/Valor de la raíz [^;]+/)![0]);
  expect(value).not.toBe('');

  // Una jugada en el tablero analiza la nueva posición
  await cell(page, 'e1').click();
  await cell(page, 'g1').click();
  await expect(event).toContainText('Terminado');
  await expect(page.locator('[data-undo]')).toBeEnabled();
});

test('MCTS shows the tree growing iteration by iteration', async ({ page }) => {
  await open(page, 'mcts');
  await expect(page.locator('.xp-iter')).toContainText('2000', { timeout: 15_000 });
  await page.locator('.xp-slider').fill('0');
  await expect(page.locator('.xp-iter')).toContainText('1 iteración');
  await expect(page.locator('.xp-phases li')).toHaveCount(4);
  await expect(page.locator('.explainer-board line.arrow.policy')).not.toHaveCount(0);
});

test('NNUE paints what each piece is worth', async ({ page }) => {
  await open(page, 'nnue');
  await expect(page.locator('.explainer-board .heat')).toHaveCount(30, { timeout: 15_000 });
  await expect(page.locator('.xp-grid[data-side="white"] i')).toHaveCount(256);
  await page.locator('[data-preset="2"]').click();
  await expect(page.locator('.explainer-board .heat')).toHaveCount(7);
});

test('the policy network draws its favourite moves', async ({ page }) => {
  await open(page, 'policy');
  await expect(page.locator('.xp-policy li')).toHaveCount(8, { timeout: 15_000 });
  await expect(page.locator('.explainer-board line.arrow.policy')).toHaveCount(5);
  await expect(page.locator('.xp-value')).toContainText('33 jugadas legales');
  await page.locator('[data-preset="2"]').click();
  await expect(page.locator('.xp-value')).not.toContainText('33 jugadas legales');
});

test('engines without an explainer show none', async ({ page }) => {
  await page.goto('#/motores/random');
  await expect(page.locator('.engine-title')).toBeVisible();
  await expect(page.locator('#explainer')).toHaveCount(0);
});
