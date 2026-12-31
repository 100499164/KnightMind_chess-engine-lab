import { clickMove, expect, movesText, openSetup, startGame, test } from './fixtures';

test('tournament options hide the aids, limit hints and block undo', async ({ page }) => {
  await openSetup(page);
  await page.locator('[data-engine="random"]').click();
  await page.locator('[data-step="2"]').click();
  await page.locator('[data-aid-preset="tournament"]').click();
  await page.locator('#allow-undo').uncheck();
  await page.locator('[data-hints="3"]').click();
  await startGame(page);

  await expect(page.locator('#evalbar')).toBeHidden();
  await expect(page.locator('#analysis-panel')).toBeHidden();
  await expect(page.locator('#btn-undo')).toBeHidden();
  await expect(page.locator('#board')).toHaveClass(/no-legal/);

  await page.locator('#btn-hint').click();
  await expect(page.locator('#board line.arrow.hint')).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#btn-hint')).toContainText('2');

  await clickMove(page, 'e2', 'e4');
  await expect(movesText(page)).toContainText('e4');
});

test('the engine answers and undo takes back the pair of moves', async ({ page }) => {
  await openSetup(page);
  await page.locator('[data-engine="greedy"]').click();
  await startGame(page);
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(2, { timeout: 10_000 });
  await page.locator('#btn-undo').click();
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(0);
});

test('losing on time ends the game', async ({ page }) => {
  await page.clock.install();
  await openSetup(page);
  await page.locator('[data-engine="random"]').click();
  await page.locator('[data-step="1"]').click();
  await page.locator('[data-clock="custom"]').click();
  await page.locator('#clock-min').fill('0.5');
  await page.locator('#clock-min').dispatchEvent('change');
  await page.locator('#clock-inc').fill('0');
  await page.locator('#clock-inc').dispatchEvent('change');
  await startGame(page);
  await expect(page.locator('.clock.running')).toBeVisible();
  await page.clock.runFor(31_000);
  await expect(page.locator('#gameover')).toHaveClass(/show/);
  await expect(page.locator('#gameover')).toContainText(/tiempo/i);
});

test('training positions show their goal', async ({ page }) => {
  await openSetup(page);
  await page.locator('[data-step="3"]').click();
  await page.locator('[data-start="training"]').click();
  await page.locator('[data-training="mate3"]').click();
  await startGame(page);
  await expect(page.locator('#goal-panel')).toBeVisible();
  await expect(page.locator('#goal-panel')).toContainText(/mate/i);
});

test('cancelling the first new game dialog goes back instead of starting a game', async ({ page }) => {
  await page.goto('#/motores');
  await page.locator('.standings:visible').first().waitFor();
  await page.evaluate(() => (location.hash = '#/jugar'));
  await expect(page.locator('#setup[open]')).toBeVisible({ timeout: 20_000 });
  await page.locator('#setup-cancel').click();
  await expect(page).toHaveURL(/#\/motores$/);
});

test('resigning asks for a second click and ends the game as a loss', async ({ page }) => {
  await openSetup(page);
  await page.locator('[data-engine="random"]').click();
  await page.locator('[data-color="white"]').click();
  await startGame(page);
  await page.locator('#btn-end').click();
  await expect(page.locator('#btn-end')).toHaveClass(/confirm/);
  await expect(page.locator('#gameover')).not.toHaveClass(/show/);
  await page.locator('#btn-end').click();
  await expect(page.locator('#gameover')).toHaveClass(/show/);
  await expect(page.locator('.gameover-title')).toHaveText(/Black wins|Ganan las negras/);
  await expect(page.locator('#btn-end')).toBeHidden();
});

test('the header button opens the new game dialog after a game has been played', async ({ page }) => {
  await openSetup(page);
  await startGame(page);
  await expect(page.locator('#setup[open]')).toHaveCount(0);
  await page.locator('.nav-cta').click();
  await expect(page.locator('#setup[open]')).toBeVisible();
  await page.locator('#setup-cancel').click();
  await page.locator('.nav-cta').click();
  await expect(page.locator('#setup[open]')).toBeVisible();
});

test('leaving the play page freezes the clock until you come back', async ({ page }) => {
  await openSetup(page);
  await page.locator('[data-engine="random"]').click();
  await page.locator('[data-step="1"]').click();
  await page.locator('[data-clock="blitz"]').click();
  await startGame(page);
  const clock = page.locator('.clock[data-clock="white"]');
  // 3:00 en formato m:ss: se pasa a segundos para comparar
  const seconds = async () => {
    const [m, s] = (await clock.innerText()).split(':').map(Number);
    return m * 60 + s;
  };
  await page.waitForTimeout(500);
  const before = await seconds();
  await page.evaluate(() => (location.hash = '#/motores'));
  await page.waitForTimeout(3000);
  await page.evaluate(() => (location.hash = '#/jugar'));
  await expect(page.locator('#view-play')).toBeVisible();
  expect(before - (await seconds())).toBeLessThan(2);
});

test('a game in progress survives a reload, and a finished one does not come back', async ({ page }) => {
  await page.goto('#/jugar');
  await expect(page.locator('#setup[open]')).toBeVisible();
  await page.locator('[data-engine="random"]').click();
  await page.locator('[data-color="white"]').click();
  await startGame(page);
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(2, { timeout: 10_000 });

  await page.reload();
  await expect(page.locator('#view-play')).toBeVisible();
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(2, { timeout: 20_000 });
  await expect(movesText(page)).toContainText('e4');
  await expect(page.locator('#setup[open]')).toHaveCount(0);

  await page.locator('#btn-end').click();
  await page.locator('#btn-end').click();
  await expect(page.locator('#gameover')).toHaveClass(/show/);
  await page.reload();
  await expect(page.locator('#setup[open]')).toBeVisible({ timeout: 20_000 });
});

test('the new game dialog opens with the last mode, opponent and colour', async ({ page }) => {
  await page.goto('#/jugar');
  await expect(page.locator('#setup[open]')).toBeVisible();
  await page.locator('[data-engine="greedy"]').click();
  await page.locator('[data-color="black"]').click();
  await startGame(page);
  await page.reload();
  await page.locator('.nav-cta').click();
  await expect(page.locator('#setup[open]')).toBeVisible();
  await expect(page.locator('[data-engine="greedy"]')).toHaveClass(/active/);
  await expect(page.locator('[data-color="black"]')).toHaveClass(/active/);
});

test('stopping an engine match clears the analysis and says so', async ({ page }) => {
  await openSetup(page, '?modo=eve&blancas=random');
  await startGame(page);
  await expect(page.locator('#moves .move:not(.empty)')).not.toHaveCount(0, { timeout: 10_000 });
  await page.locator('#btn-end').click();
  await expect(page.locator('#gameover')).toHaveClass(/show/);
  await expect(page.locator('#analysis .analysis-empty')).toBeVisible();
  await expect(page.locator('.coach-text')).toHaveText(/Game stopped|Partida detenida/);
});

test('on a phone, playing a move does not scroll the page to the move list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSetup(page);
  await page.locator('[data-engine="random"]').click();
  await page.locator('[data-color="white"]').click();
  await startGame(page);
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(2, { timeout: 10_000 });
  const before = await page.evaluate(() => window.scrollY);
  await clickMove(page, 'd2', 'd4');
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(4, { timeout: 10_000 });
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('on a phone the play controls fit in two rows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSetup(page);
  await startGame(page);
  const box = await page.locator('.play-main > .board-controls, .board-controls').first().boundingBox();
  // Una fila de botones mide unos 34 px: dos filas y el hueco entre ellas quedan por debajo de 80
  expect(box!.height).toBeLessThan(80);
  await expect(page.locator('#btn-flip')).toHaveAccessibleName(/Flip|Girar/);
});

test('the PGN records a resignation and a stopped engine match', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const copiedPgn = async () => {
    await page.locator('#btn-pgn').click();
    return page.evaluate(() => navigator.clipboard.readText());
  };
  await openSetup(page);
  await page.locator('[data-engine="random"]').click();
  await page.locator('[data-color="white"]').click();
  await startGame(page);
  await page.locator('#btn-end').click();
  await page.locator('#btn-end').click();
  await page.locator('#gameover-close').click();
  let pgn = await copiedPgn();
  expect(pgn).toContain('[Result "0-1"]');
  expect(pgn).toContain('[Termination "normal"]');
  expect(pgn).toMatch(/\{(White resigns|Las blancas abandonan)\.\} 0-1/);

  await page.locator('#btn-new').click();
  await page.locator('[data-mode="eve"]').click();
  await startGame(page);
  await expect(page.locator('#moves .move:not(.empty)')).not.toHaveCount(0, { timeout: 10_000 });
  await page.locator('#btn-end').click();
  await page.locator('#gameover-close').click();
  pgn = await copiedPgn();
  expect(pgn).toContain('[Result "*"]');
  expect(pgn).toContain('[Termination "unterminated"]');
});

test('after a reload the hints left and undo carry on from where they were', async ({ page }) => {
  await page.goto('#/jugar');
  await expect(page.locator('#setup[open]')).toBeVisible();
  await page.locator('[data-engine="random"]').click();
  await page.locator('[data-color="white"]').click();
  await startGame(page);
  await page.locator('#btn-hint').click();
  await expect(page.locator('#btn-hint')).toContainText('2', { timeout: 10_000 });
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(2, { timeout: 10_000 });

  await page.reload();
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(2, { timeout: 20_000 });
  await expect(page.locator('#btn-hint')).toContainText('2');
  await page.locator('#btn-undo').click();
  await expect(page.locator('#moves .move:not(.empty)')).toHaveCount(0);
});

test('a saved game with an engine that no longer exists is dropped', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'km-current-game',
      JSON.stringify({
        v: 1,
        config: {
          white: { kind: 'human' },
          black: { kind: 'engine', engine: 'ghost', movetimeMs: 1000 },
          startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          settings: {},
        },
        moves: [],
        evals: [],
        clock: null,
        hintsLeft: 3,
      }),
    );
  });
  await page.goto('#/jugar');
  await expect(page.locator('#setup[open]')).toBeVisible({ timeout: 20_000 });
});
