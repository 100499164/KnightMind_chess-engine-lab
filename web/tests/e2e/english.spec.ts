import type { Page } from '@playwright/test';
import { expect, openSetup, startGame, test } from './fixtures';

// Con el navegador en inglés no debe quedar ni una palabra en español en la interfaz
test.use({ locale: 'en-US', lang: 'en' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
});

// Letras y palabras que solo aparecen en español (los nombres propios de las partidas de ejemplo no cuentan)
const SPANISH = /[áéíóúñ¿¡]|\b(de|del|la|las|los|el|una|con|sin|para|por|que|jugada|jugadas|partida|motor|motores|tablero|blancas|negras|pistas|tiempo|aleatorio|evolutivo|cazamates)\b/i;

/** Textos visibles o legibles por lectores de pantalla que contienen español. */
async function spanishIn(page: Page): Promise<string[]> {
  const found = await page.evaluate((source) => {
    const re = new RegExp(source, 'i');
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      // <noscript> solo se muestra sin JavaScript y avisa en los dos idiomas
      if (!parent || parent.closest('script, style, textarea, noscript')) continue;
      const text = n.textContent!.trim();
      if (text && re.test(text)) out.push(text);
    }
    // El botón de idioma se anuncia en el idioma al que lleva ("Leer en español")
    for (const el of document.querySelectorAll('[title]:not(#lang-switch), [aria-label]:not(#lang-switch), [placeholder], [alt]'))
      for (const attr of ['title', 'aria-label', 'placeholder', 'alt']) {
        const v = el.getAttribute(attr);
        if (v && re.test(v)) out.push(`${attr}="${v}"`);
      }
    return out;
  }, SPANISH.source);
  return [...new Set(found)];
}

test('the page starts in English', async ({ page }) => {
  await page.goto('#/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#lang-switch')).toHaveText('ES');
  await expect(page.locator('#live-moves')).not.toBeEmpty({ timeout: 15_000 });
  expect(await spanishIn(page)).toEqual([]);
});

test('engine pages are in English', async ({ page }) => {
  await page.goto('#/motores');
  await expect(page.locator('#view-engines .st-name')).toHaveCount(10);
  expect(await spanishIn(page)).toEqual([]);
  for (const id of ['random', 'mcts', 'alphabeta', 'nnue', 'alphazero', 'evolved']) {
    await page.goto(`#/motores/${id}`);
    await expect(page.locator('.engine-title')).toBeVisible();
    await expect(page.locator('.explainer, .engine-pager').first()).toBeVisible();
    expect(await spanishIn(page), id).toEqual([]);
  }
});

test('every engine walkthrough is in English', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const id of ['random', 'greedy', 'policy', 'minimax', 'mcts', 'alphazero', 'pns', 'alphabeta', 'evolved', 'nnue']) {
    await page.goto(`#/motores/${id}`);
    await page.locator('#explainer').scrollIntoViewIfNeeded();
    await expect(page.locator('.studio-step')).not.toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('.studio')).not.toHaveClass(/loading/, { timeout: 30_000 });
    const steps = await page.locator('.studio-step').count();
    for (let i = 0; i < steps; i++) {
      await page.locator(`.studio-step[data-step="${i}"]`).click();
      await expect(page.locator('.studio-count')).toHaveText(`Step ${i + 1} of ${steps}`);
      expect(await spanishIn(page), `${id} step ${i + 1}`).toEqual([]);
    }
  }
});

test('the setup dialog and the game are in English', async ({ page }) => {
  await openSetup(page);
  expect(await spanishIn(page)).toEqual([]);
  await startGame(page);
  await expect(page.locator('#setup[open]')).toHaveCount(0);
  await expect(page.locator('#moves')).toBeVisible();
  expect(await spanishIn(page)).toEqual([]);
});

test('blindfold mode speaks English notation', async ({ page }) => {
  await openSetup(page, '?modo=ciegas');
  await startGame(page);
  await expect(page.locator('#blind-label')).toHaveText('Your move');
  await expect(page.locator('#blind-input')).toHaveAttribute('placeholder', /Nf3/);
  expect(await spanishIn(page)).toEqual([]);
});

test('the review page is in English', async ({ page }) => {
  await page.goto('#/analisis');
  await page.locator('#review-pgn').fill('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#');
  await page.locator('#review-run').click();
  await expect(page.locator('#review-progress-text')).toHaveText(/finished|complete/i, { timeout: 30_000 });
  expect(await spanishIn(page)).toEqual([]);
});

test('the puzzles page is in English', async ({ page }) => {
  await page.goto('#/puzles');
  await expect(page.locator('#puzzle-title')).toContainText('Your move');
  expect(await spanishIn(page)).toEqual([]);
  // También al terminar, con los temas y la dificultad a la vista
  await page.locator('#puzzle-solution').click();
  await expect(page.locator('#puzzle-title')).toHaveText('Solution');
  expect(await spanishIn(page)).toEqual([]);
});

test('the language switch reloads the page in Spanish', async ({ page }) => {
  await page.goto('#/motores');
  await page.locator('#lang-switch').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.locator('#lang-switch')).toHaveText('EN');
  await expect(page.locator('.page-title')).toContainText('uno por uno');
});

test.describe('with no language chosen', () => {
  test.use({ locale: 'es-ES', lang: null });
  test('a Spanish browser still gets the site in English', async ({ page }) => {
    await page.goto('#/motores');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#lang-switch')).toHaveText('ES');
  });
});
