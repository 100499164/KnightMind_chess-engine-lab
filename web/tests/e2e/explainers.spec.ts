import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const index = (sq: string) => (Number(sq[1]) - 1) * 8 + 'abcdefgh'.indexOf(sq[0]);
const cell = (page: Page, sq: string) => page.locator(`.explainer-board .square[data-square="${index(sq)}"]`);
const say = (page: Page) => page.locator('.studio-say');
const step = (page: Page, n: number) => page.locator(`.studio-step[data-step="${n - 1}"]`);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function open(page: Page, id: string) {
  await page.goto(`#/motores/${id}`);
  await page.locator('#explainer').scrollIntoViewIfNeeded();
  await expect(page.locator('.studio-step')).not.toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.studio')).not.toHaveClass(/loading/, { timeout: 30_000 });
  await expect(page.locator('.studio-stage')).not.toBeEmpty();
}

const ENGINES: { id: string; steps: number; first: RegExp }[] = [
  { id: 'random', steps: 4, first: /33 jugadas legales/ },
  { id: 'greedy', steps: 4, first: /18 jugadas/ },
  { id: 'policy', steps: 4, first: /12 capas/ },
  { id: 'minimax', steps: 5, first: /sus propias jugadas/ },
  { id: 'mcts', steps: 5, first: /Selección/ },
  { id: 'alphazero', steps: 4, first: /política reparte/ },
  { id: 'pns', steps: 4, first: /fuerce el mate/ },
  { id: 'alphabeta', steps: 4, first: /ventana/ },
  { id: 'evolved', steps: 4, first: /suma de términos/ },
  { id: 'nnue', steps: 4, first: /entradas encendidas/ },
];

test('the walkthrough stays in the article while the engine is thinking', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('#/motores/alphazero');
  const studio = page.locator('.studio');
  const inSection = await studio.evaluate((panel) => new Promise<boolean>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!panel.classList.contains('loading')) return;
      observer.disconnect();
      const bounds = panel.getBoundingClientRect();
      const section = panel.closest('#explainer')!.getBoundingClientRect();
      resolve(bounds.top >= section.top && bounds.left >= section.left && bounds.right <= section.right);
    });
    observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
    panel.scrollIntoView({ behavior: 'instant' });
  }));
  expect(inSection).toBe(true);
  await expect(page.locator('.studio-stage')).not.toBeEmpty({ timeout: 30_000 });
});

for (const e of ENGINES) {
  test(`${e.id}: the walkthrough steps through the position`, async ({ page }) => {
    await open(page, e.id);
    await expect(page.locator('.studio-step')).toHaveCount(e.steps);
    await expect(step(page, 1)).toHaveAttribute('aria-selected', 'true');
    await expect(say(page)).toContainText(e.first);

    // Cada paso cambia la narración y el escenario
    const seen = new Set<string>();
    for (let i = 1; i <= e.steps; i++) {
      if (i > 1) await page.locator('[data-act="next"]').click();
      await expect(step(page, i)).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.studio-count')).toContainText(`Paso ${i} de ${e.steps}`);
      seen.add((await say(page).innerHTML()) + (await page.locator('.studio-stage').innerHTML()));
    }
    expect(seen.size).toBe(e.steps);
    await expect(page.locator('[data-act="next"]')).toBeDisabled();

    // El tablero dibuja algo en algún paso
    const marks = page.locator('.explainer-board line.arrow, .explainer-board .heat');
    let drawn = 0;
    for (let i = 1; i <= e.steps && !drawn; i++) {
      await step(page, i).click();
      drawn = await marks.count();
    }
    expect(drawn).toBeGreaterThan(0);
  });
}

test('the keyboard moves between steps', async ({ page }) => {
  await open(page, 'policy');
  await step(page, 1).focus();
  await page.keyboard.press('ArrowRight');
  await expect(step(page, 2)).toHaveAttribute('aria-selected', 'true');
  await expect(step(page, 2)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(step(page, 2)).toHaveAttribute('aria-selected', 'true');
});

test('Greedy shows the reply it never looks at', async ({ page }) => {
  await open(page, 'greedy');
  await step(page, 4).click();
  await expect(say(page)).toContainText('Qxd5');
  await expect(say(page)).toContainText('exd5');
  await expect(page.locator('.xv-versus .bad')).toContainText('−8,5');
  await expect(page.locator('.explainer-board line.arrow.hint')).toHaveCount(1);
});

test('Minimax backs values up to the root and Alpha-Beta prunes the same tree', async ({ page }) => {
  await open(page, 'minimax');
  await step(page, 4).click();
  await expect(say(page)).toContainText('La raíz se queda con el máximo');
  const value = (await say(page).textContent())!.match(/[+−]?\d+,\d/)![0];
  await expect(page.locator('.xp-node.pruned')).toHaveCount(0);

  await open(page, 'alphabeta');
  await step(page, 4).click();
  await expect(say(page)).toContainText(`Valor ${value}`);
  await expect(page.locator('.xp-node.pruned')).not.toHaveCount(0);
  // El deslizador recorre la poda paso a paso
  await step(page, 2).click();
  await page.locator('.studio-scrub').fill('0');
  await expect(say(page)).toContainText('(−∞, +∞)');
});

test('Mate Hunter proves the mate and draws it', async ({ page }) => {
  await open(page, 'pns');
  await step(page, 4).click();
  await expect(say(page)).toContainText('Mate en 2');
  await expect(say(page)).toContainText('Bxf7#');
  await expect(page.locator('.explainer-board line.arrow.best')).toHaveCount(1);
  // Sin mate forzado, lo dice
  await page.locator('.explainer-presets .chip', { hasText: 'Italiana' }).click();
  await expect(say(page)).toContainText('No hay mate forzado', { timeout: 30_000 });
});

test('playing a move reruns the walkthrough on the new position', async ({ page }) => {
  await open(page, 'policy');
  await step(page, 2).click();
  await expect(say(page)).toContainText('De 33 jugadas legales');
  await cell(page, 'e1').click();
  await cell(page, 'g1').click();
  await expect(say(page)).not.toContainText('De 33 jugadas legales', { timeout: 20_000 });
  await expect(step(page, 2)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-undo]')).toBeEnabled();
  await expect(page.locator('.explainer-presets .chip[aria-pressed="true"]')).toHaveCount(0);
  await page.locator('[data-undo]').click();
  await expect(say(page)).toContainText('De 33 jugadas legales', { timeout: 20_000 });
});

test('the play button walks through the whole tour', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await open(page, 'nnue');
  await page.locator('[data-act="play"]').click();
  await expect(page.locator('[data-act="play"]')).toHaveAttribute('aria-label', 'Pausa');
  for (let i = 2; i <= 4; i++) {
    await page.clock.runFor(4500);
    await expect(step(page, i)).toHaveAttribute('aria-selected', 'true');
  }
  await page.clock.runFor(4500);
  await expect(page.locator('[data-act="play"]')).toHaveAttribute('aria-label', 'Reproducir el recorrido');
});
