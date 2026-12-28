import { expect, openSetup, startGame, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  // Voz simulada: se registra lo que se leería en voz alta
  await page.addInitScript(() => {
    const w = window as unknown as { __spoken: string[] };
    w.__spoken = [];
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
      constructor(public text: string) {}
    };
    Object.defineProperty(window, 'speechSynthesis', {
      value: { cancel() {}, getVoices: () => [], speak: (u: { text: string }) => w.__spoken.push(u.text) },
    });
  });
});

test('blindfold game: no board, Spanish input, suggestions and speech', async ({ page }) => {
  await openSetup(page, '?modo=ciegas&rival=random');
  await startGame(page);
  await expect(page.locator('.board-frame:not(.live-frame)')).toBeHidden();

  const input = page.locator('#blind-input');
  await input.fill('C');
  await expect(page.locator('#blind-suggest .chip')).toHaveText(['Ca3', 'Cc3', 'Cf3', 'Ch3']);

  await input.fill('Dh5');
  await input.press('Enter');
  await expect(page.locator('#blind-feedback')).toContainText(/no es una jugada legal/);

  await input.fill('cf3');
  await input.press('Enter');
  await expect(page.locator('#blind-who')).not.toBeEmpty({ timeout: 10_000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.length), { timeout: 10_000 })
    .toBeGreaterThan(0);

  await page.locator('#blind-square').fill('f3');
  await page.locator('#blind-query button').click();
  await expect(page.locator('#blind-query-answer')).toContainText('caballo blanco');
});

test('a blindfold training position reveals the board at the end', async ({ page }) => {
  await openSetup(page, '?modo=ciegas');
  await page.locator('[data-step="3"]').click();
  await page.locator('[data-start="training"]').click();
  await page.locator('[data-training="backrank"]').click();
  await startGame(page);
  await expect(page.locator('#blind-intro')).toBeVisible();

  const input = page.locator('#blind-input');
  await input.fill('Ta8');
  await input.press('Enter');
  await expect(page.locator('#gameover')).toHaveClass(/show/, { timeout: 10_000 });
  await expect(page.locator('.board-frame:not(.live-frame)')).toBeVisible();
});
