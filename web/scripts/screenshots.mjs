// Regenerates the README media: docs/*.png and docs/intro.webp in English, docs/es/* in Spanish.
//
//   npm run build && npx vite preview --port 4173      (in another terminal)
//   npm run screenshots                                 (both languages)
//   npm run screenshots -- --lang es --only review,intro
//
// Options: --base <url> (default http://localhost:4173/), --lang en|es|all, --only <scene,...>.
// Scenes: home, play, setup, review, puzzles, explainer, intro.
//
// Screenshots are taken at device scale 1 with reduced motion and a fixed Math.random, so the
// positions are the same on every run (the engines still think against the clock, so the numbers
// in the analysis panels change a little). The intro is captured frame by frame under Playwright's
// fake clock, which also drives requestAnimationFrame, and encoded as an animated WebP with Python
// and Pillow (`pip install pillow`); without them the frames are kept as PNGs next to the output.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const BASE = opt('base', 'http://localhost:4173/');
const LANGS = opt('lang', 'all') === 'all' ? ['en', 'es'] : [opt('lang')];
const ONLY = opt('only', '')?.split(',').filter(Boolean);
const DOCS = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs');
const INTRO_FPS = 15;
const INTRO_SECONDS = 14;

/** Bundled Chromium if it is installed, otherwise the system Chrome. */
async function launch() {
  try {
    return await chromium.launch();
  } catch {
    return chromium.launch({ channel: 'chrome' });
  }
}

/** A page in the given language with the intro skipped and a fixed random source. */
async function open(browser, lang, viewport, { intro = false } = {}) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    locale: lang === 'es' ? 'es-ES' : 'en-US',
    reducedMotion: intro ? 'no-preference' : 'reduce',
  });
  await ctx.addInitScript(
    ([lang, intro]) => {
      localStorage.setItem('lang', lang);
      if (!intro) sessionStorage.setItem('intro-seen', '1');
      Math.random = () => 0;
    },
    [lang, intro],
  );
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`  page error: ${e.message}`));
  return page;
}

const SCENES = {
  async home(browser, lang, out) {
    const page = await open(browser, lang, { width: 1400, height: 900 });
    await page.goto(`${BASE}#/`);
    await page.locator('#live-moves').filter({ hasText: /\S/ }).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(6_000);
    await page.screenshot({ path: join(out, 'screenshot.png') });
    await page.context().close();
  },

  async play(browser, lang, out) {
    const page = await open(browser, lang, { width: 1400, height: 900 });
    await page.goto(`${BASE}#/jugar?modo=eve`);
    await page.locator('#setup[open]').waitFor();
    await page.selectOption('#eve-white', 'evolved');
    await page.selectOption('#eve-black', 'nnue');
    await page.locator('.setup-form').evaluate((f) => f.requestSubmit());
    await page.locator('#moves .move').nth(21).waitFor({ timeout: 120_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, 'play.png') });
    await page.context().close();
  },

  async setup(browser, lang, out) {
    const page = await open(browser, lang, { width: 1400, height: 900 });
    await page.goto(`${BASE}#/jugar`);
    await page.locator('#setup[open]').waitFor();
    await page.waitForTimeout(400);
    await page.locator('#setup').screenshot({ path: join(out, 'setup.png') });
    await page.context().close();
  },

  async review(browser, lang, out) {
    const page = await open(browser, lang, { width: 1440, height: 900 });
    await page.goto(`${BASE}#/analisis`);
    await page.locator('#review-sample').click();
    await page.locator('#review-export:enabled').waitFor({ timeout: 120_000 });
    // Morphy's queen sacrifice, 16. Qb8+
    await page.locator('.move[data-ply="31"]').click();
    await page.evaluate(() => {
      const top = document.querySelector('#review-board').getBoundingClientRect().top + scrollY;
      scrollTo(0, top - 150);
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, 'review.png') });
    await page.context().close();
  },

  async puzzles(browser, lang, out) {
    const page = await open(browser, lang, { width: 1440, height: 900 });
    await page.goto(`${BASE}#/puzles`);
    await page.locator('#puzzle-info').filter({ hasText: /\d/ }).waitFor();
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, 'puzzles.png') });
    await page.context().close();
  },

  async explainer(browser, lang, out) {
    const page = await open(browser, lang, { width: 1440, height: 1000 });
    await page.goto(`${BASE}#/motores/greedy`);
    await page.locator('#explainer').scrollIntoViewIfNeeded();
    await page.locator('.studio:not(.loading) .studio-stage').waitFor({ timeout: 30_000 });
    await page.locator('.studio-step').nth(3).click();
    await page.waitForTimeout(800);
    // The section's title and the studio, clipped on the full page
    const box = await page.evaluate(() => {
      const head = document.querySelector('.explainer-head').getBoundingClientRect();
      const studio = document.querySelector('.studio').getBoundingClientRect();
      return { x: studio.left + scrollX, y: head.top + scrollY, width: studio.width, height: studio.bottom - head.top };
    });
    await page.screenshot({ path: join(out, 'explainer.png'), fullPage: true, clip: box });
    await page.context().close();
  },

  async intro(browser, lang, out) {
    const page = await open(browser, lang, { width: 720, height: 450 }, { intro: true });
    await page.clock.install();
    await page.goto(`${BASE}#/`);
    const frames = mkdtempSync(join(tmpdir(), 'knightmind-intro-'));
    const step = Math.round(1000 / INTRO_FPS);
    const count = INTRO_SECONDS * INTRO_FPS;
    for (let i = 0; i < count; i++) {
      await page.clock.runFor(step);
      await page.screenshot({ path: join(frames, `${String(i).padStart(4, '0')}.png`) });
    }
    await page.context().close();
    const target = join(out, 'intro.webp');
    const encoder = `
import glob, sys
from PIL import Image
files = sorted(glob.glob(sys.argv[1] + '/*.png'))
imgs = [Image.open(f).convert('RGB') for f in files]
imgs[0].save(sys.argv[2], save_all=True, append_images=imgs[1:], duration=int(sys.argv[3]), loop=0, quality=72, method=6)
`;
    try {
      execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', encoder, frames, target, String(step)], {
        stdio: 'inherit',
      });
      rmSync(frames, { recursive: true, force: true });
    } catch {
      console.error(`  could not encode the WebP (Python with Pillow is needed); the frames are in ${frames}`);
    }
  },
};

const browser = await launch();
for (const lang of LANGS) {
  const out = lang === 'en' ? DOCS : join(DOCS, lang);
  mkdirSync(out, { recursive: true });
  for (const [name, scene] of Object.entries(SCENES)) {
    if (ONLY?.length && !ONLY.includes(name)) continue;
    const started = Date.now();
    await scene(browser, lang, out);
    console.log(`${lang} ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  }
}
await browser.close();
