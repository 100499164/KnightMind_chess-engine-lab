import { defineConfig, devices } from '@playwright/test';

// Pruebas de extremo a extremo contra la versión compilada (`npm run build` antes).
// En local se usa el Chrome instalado; en CI, el Chromium que descarga Playwright.
const CI = !!process.env.CI;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  retries: CI ? 1 : 0,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    // Navegador en español: la web debe abrirse igualmente en inglés si el visitante no ha elegido idioma
    locale: 'es-ES',
    ...(CI ? {} : { channel: 'chrome' }),
  },
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/',
    reuseExistingServer: !CI,
  },
});
