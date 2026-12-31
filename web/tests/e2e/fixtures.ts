import { test as base, expect, type Page } from '@playwright/test';

// Cada prueba falla si la página registra errores en la consola
// Idioma de la interfaz en cada prueba: la mayoría comprueba los textos en español, así que se elige
// español como haría el visitante con el botón ES; `test.use({ lang: 'en' })` para inglés y `null`
// para no elegir ninguno (la web arranca en inglés)
export const test = base.extend<{ errors: string[]; lang: 'es' | 'en' | null; chooseLang: void }>({
  lang: ['es', { option: true }],
  chooseLang: [
    async ({ page, lang }, use) => {
      // Solo si aún no hay idioma: el botón ES/EN recarga la página y su elección debe mandar
      if (lang) await page.addInitScript((l) => localStorage.getItem('lang') || localStorage.setItem('lang', l), lang);
      await use();
    },
    { auto: true },
  ],
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      await use(errors);
      expect(errors, 'errores de consola').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Índice 0–63 de una casilla ("e4") tal como lo usa el tablero en data-square. */
const index = (sq: string) => (Number(sq[1]) - 1) * 8 + 'abcdefgh'.indexOf(sq[0]);
export const square = (page: Page, sq: string) => page.locator(`#board .square[data-square="${index(sq)}"]`);

export async function clickMove(page: Page, from: string, to: string) {
  await square(page, from).click();
  await square(page, to).click();
}

export async function dragMove(page: Page, from: string, to: string) {
  const a = (await square(page, from).boundingBox())!;
  const b = (await square(page, to).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x + b.width) / 2, (a.y + b.y + b.height) / 2, { steps: 5 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
}

/** Abre la vista de juego con las opciones por defecto y el diálogo de partida abierto. */
export async function openSetup(page: Page, query = '') {
  // Opciones por defecto: se borra lo guardado antes de que cargue la página (recargar después no
  // sirve: la app limpia los parámetros de la URL en cuanto abre el diálogo)
  await page.addInitScript(() => {
    const lang = localStorage.getItem('lang');
    localStorage.clear();
    if (lang) localStorage.setItem('lang', lang);
  });
  await page.goto(`#/jugar${query}`);
  await expect(page.locator('#setup[open]')).toBeVisible();
}

export const startGame = (page: Page) => page.locator('.setup-form').evaluate((f: HTMLFormElement) => f.requestSubmit());

export const movesText = (page: Page) => page.locator('#moves');
