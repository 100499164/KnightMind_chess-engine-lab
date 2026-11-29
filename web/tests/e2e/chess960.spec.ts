import { dragMove, expect, movesText, openSetup, startGame, test } from './fixtures';
import type { Page } from '@playwright/test';

async function startFromFen(page: Page, fen: string) {
  await openSetup(page, '?rival=random');
  await page.locator('[data-color="white"]').click();
  await page.locator('[data-step="3"]').click();
  await page.locator('[data-start="fen"]').click();
  await page.locator('#start-fen').fill(fen);
  await startGame(page);
}

// Rey en e1 y torre en b1: el enroque largo de Chess960
const FEN = '4k3/8/8/8/8/8/8/1R2K3 w B - 0 1';

test('castles by dropping the king on its rook', async ({ page }) => {
  await startFromFen(page, FEN);
  await dragMove(page, 'e1', 'b1');
  await expect(movesText(page)).toContainText('O-O-O');
});

test('castles by dropping the king on its destination square', async ({ page }) => {
  await startFromFen(page, FEN);
  await dragMove(page, 'e1', 'c1');
  await expect(movesText(page)).toContainText('O-O-O');
});

test('starts a numbered Chess960 position', async ({ page }) => {
  await openSetup(page, '?rival=random');
  await page.locator('[data-step="3"]').click();
  await page.locator('[data-start="chess960"]').click();
  await page.locator('#n960').fill('518');
  await startGame(page);
  await expect(page.locator('#goal-panel')).toContainText('518');
});
