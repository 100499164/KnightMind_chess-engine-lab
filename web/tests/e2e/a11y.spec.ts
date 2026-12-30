import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import data from '../../src/data/puzzles.json' with { type: 'json' };
import { emptyStats, pickPuzzle, type Puzzle } from '../../src/game/puzzles';
import { expect, openSetup, startGame, test } from './fixtures';

// Cada página y sus estados principales, revisados con axe contra WCAG 2.1 AA: no se admite ninguna
// violación grave o crítica.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('intro-seen', '1');
    Math.random = () => 0;
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function audit(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  expect.soft(serious, label).toEqual([]);
}

const puzzle = pickPuzzle(data.puzzles as Puzzle[], emptyStats(), 'all', 'normal', null, () => 0)!;
const index = (sq: string) => (Number(sq[1]) - 1) * 8 + 'abcdefgh'.indexOf(sq[0]);

for (const locale of ['es-ES', 'en-US']) {
  test.describe(locale, () => {
    test.use({ locale });

    test('home and engine pages', async ({ page }) => {
      await page.goto('#/');
      await expect(page.locator('#live-moves')).not.toBeEmpty({ timeout: 15_000 });
      await audit(page, 'home');

      await page.goto('#/motores');
      await expect(page.locator('#view-engines .st-name')).toHaveCount(10);
      await audit(page, 'engines');

      for (const id of ['greedy', 'mcts', 'evolved']) {
        await page.goto(`#/motores/${id}`);
        await page.locator('#explainer').scrollIntoViewIfNeeded();
        await expect(page.locator('.studio')).not.toHaveClass(/loading/, { timeout: 30_000 });
        await expect(page.locator('.studio-stage')).not.toBeEmpty();
        await page.locator('.studio-step').nth(1).click();
        await audit(page, `engine ${id}`);
      }
    });

    test('setting up and playing a game', async ({ page }) => {
      await openSetup(page);
      await audit(page, 'setup dialog');
      await startGame(page);
      await expect(page.locator('#setup[open]')).toHaveCount(0);
      await page.locator(`#board .square[data-square="${index('e2')}"]`).click();
      await page.locator(`#board .square[data-square="${index('e4')}"]`).click();
      await expect(page.locator('#moves .move')).not.toHaveCount(0);
      await audit(page, 'game');
    });

    test('reviewing a game', async ({ page }) => {
      await page.goto('#/analisis');
      await audit(page, 'review input');
      await page.locator('#review-sample').click();
      await expect(page.locator('#review-export')).toBeEnabled({ timeout: 60_000 });
      await page.locator('.move[data-ply="31"]').click();
      await audit(page, 'review result');
    });

    test('solving a puzzle', async ({ page }) => {
      await page.goto('#/puzles');
      await expect(page.locator('#puzzle-info')).toContainText(`${puzzle.id}`);
      await audit(page, 'puzzle');
      for (let i = 1; i < puzzle.moves.length; i += 2) {
        const uci = puzzle.moves[i];
        await page.locator(`#puzzle-board .square[data-square="${index(uci.slice(0, 2))}"]`).click();
        await page.locator(`#puzzle-board .square[data-square="${index(uci.slice(2, 4))}"]`).click();
        if (uci.length > 4) await page.locator('.promotion-choice').nth('qnrb'.indexOf(uci[4])).dispatchEvent('pointerdown');
        if (i + 2 < puzzle.moves.length) await page.waitForTimeout(900);
      }
      await expect(page.locator('#puzzle-delta')).toHaveClass(/up/, { timeout: 10_000 });
      await audit(page, 'puzzle solved');
    });
  });
}
