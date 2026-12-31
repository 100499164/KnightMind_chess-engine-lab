import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/board.css';
import './styles/play.css';
import './styles/home.css';
import './styles/pages.css';
import './styles/mascot.css';
import './styles/intro.css';
import './styles/review.css';
import './styles/puzzles.css';
import './styles/explainers.css';

import { App, type PlayerConfig } from './app';
import { loadSavedGame } from './game/saved-game';
import { lang, switchLang, t, translateStatic } from './i18n';
import { mascotSvg, type Mood } from './brand/mascot';
import type { TrainingPosition } from './data/positions';
import { Rules, START_FEN } from './engine/rules';
import { loadSettings } from './game/settings';
import { LandingPage } from './pages/landing';
import { renderEnginePage, renderEnginesIndex } from './pages/engines';
import { Explainer } from './explainers/studio';
import { REVIEW_HANDOFF_KEY, ReviewPage } from './pages/review';
import { PuzzlesPage } from './pages/puzzles';
import { SetupDialog, type SetupOptions } from './pages/setup';
import { navigate, onRouteChange, type Route } from './router';
import { introSeen, playIntro } from './ui/intro';
import { isMuted, setMuted } from './ui/sound';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

export function toast(text: string) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 1800);
}

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t.common.copied(label));
  } catch {
    prompt(label, text);
  }
}

function setupTheme() {
  const select = $<HTMLSelectElement>('#theme');
  const saved = localStorage.getItem('theme') ?? 'knight';
  select.value = saved;
  document.body.dataset.theme = saved;
  select.addEventListener('change', () => {
    document.body.dataset.theme = select.value;
    localStorage.setItem('theme', select.value);
  });

  const soundBtn = $('#btn-sound');
  const renderSound = () => {
    soundBtn.innerHTML = isMuted()
      ? '<svg class="icon-svg" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l4 6M21 9l-4 6"/></svg>'
      : '<svg class="icon-svg" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
    soundBtn.title = isMuted() ? t.play.soundOn : t.play.soundOff;
  };
  renderSound();
  soundBtn.addEventListener('click', () => {
    setMuted(!isMuted());
    renderSound();
  });
}

// ------------------------------------------------------------------ Vista de juego (carga diferida)

let playReady: Promise<(opts?: SetupOptions) => void> | null = null;
// Hasta que el usuario empieza su primera partida, la de fondo es solo decorado: cancelar el diálogo
// vuelve a la página anterior en vez de dejarla a la vista como si la hubiera elegido
let gameStarted = false;
let playApp: App | null = null;
let backHash = '#/';

function ensurePlay() {
  playReady ??= (async () => {
    const loading = $('#loading');
    loading.classList.remove('hidden');
    try {
      const rules = await Rules.create();
      const app = new App(rules);
      playApp = app;
      // Las aperturas de entrenamiento se guardan como jugadas: se reproducen para obtener la FEN
      const scratch = await Rules.create();
      const resolveFen = (p: TrainingPosition) => {
        if (p.fen) return p.fen;
        if (!scratch.load(START_FEN)) return null;
        for (const uci of (p.moves ?? '').split(' ').filter(Boolean)) if (scratch.play(uci) === null) return null;
        return scratch.fen();
      };
      const setup = new SetupDialog(
        app.engineList(),
        resolveFen,
        (config) => {
          if (!app.newGame(config)) toast(t.play.invalidFen);
          else gameStarted = true;
        },
        (n) => scratch.chess960Fen(n),
        () => {
          if (!gameStarted) navigate(backHash);
        },
      );
      $('#btn-new').addEventListener('click', () => setup.open());
      $('#gameover-new').addEventListener('click', () => setup.open());
      $('#btn-pgn').addEventListener('click', () => copy(app.pgn(), 'PGN'));
      $('#btn-fen').addEventListener('click', () => copy(app.currentFen(), 'FEN'));
      // Analizar: la partida pasa a la vista de análisis como PGN
      const review = () => {
        sessionStorage.setItem(REVIEW_HANDOFF_KEY, app.pgn());
        navigate('#/analisis');
      };
      $('#btn-review').addEventListener('click', review);
      $('#gameover-review').addEventListener('click', review);
      // Si había una partida a medias (recarga, pestaña cerrada), se recupera tal cual
      // (salvo que nombre un motor que ya no existe: entonces se descarta y se empieza de cero)
      const saved = loadSavedGame();
      const known = (p: PlayerConfig) => p.kind === 'human' || app.engineList().some((e) => e.id === p.engine);
      if (saved && known(saved.config.white) && known(saved.config.black) && app.newGame(saved.config, saved)) gameStarted = true;
      else
        app.newGame({
          white: { kind: 'human' },
          black: { kind: 'engine', engine: 'alphabeta', movetimeMs: 1000 },
          startFen: START_FEN,
          settings: loadSettings(),
        }, undefined, false);
      return (opts?: SetupOptions) => setup.open(opts);
    } finally {
      loading.classList.add('hidden');
    }
  })();
  return playReady;
}

// ------------------------------------------------------------------ Rutas

/** Idioma: textos del HTML estático, metadatos y el botón para cambiar de idioma. */
function setupLanguage() {
  document.documentElement.lang = lang;
  document.title = t.meta.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', t.meta.description);
  translateStatic();
  const btn = $<HTMLButtonElement>('#lang-switch');
  const next = lang === 'es' ? 'en' : 'es';
  btn.textContent = next.toUpperCase();
  btn.title = t.nav.switchTo;
  // El nombre accesible empieza por el texto visible (ES/EN) para quien usa control por voz
  btn.setAttribute('aria-label', `${next.toUpperCase()} · ${t.nav.switchTo}`);
  btn.lang = next;
  btn.addEventListener('click', () => switchLang(next));
}

function main() {
  setupLanguage();
  // Mascotas declaradas en el HTML estático (marca de la cabecera, pantalla de carga)
  document.querySelectorAll<HTMLElement>('[data-mascot]').forEach((el) => {
    const kind = el.dataset.mascot!;
    el.innerHTML = kind === 'compact' ? mascotSvg({ compact: true }) : mascotSvg({ mood: kind as Mood });
  });
  setupTheme();
  const landing = new LandingPage($('#view-home'));
  const reviewPage = new ReviewPage($('#view-review'), () => Rules.create());
  const puzzlesPage = new PuzzlesPage($('#view-puzzles'), () => Rules.create());
  let explainer: Explainer | null = null;
  let firstRoute = true;
  // La presentación sale al entrar por la portada, una vez por sesión, y se puede repetir desde el pie
  document.getElementById('replay-intro')?.addEventListener('click', () => {
    window.scrollTo({ top: 0 });
    void playIntro();
  });

  onRouteChange(async (route: Route) => {
    document.querySelectorAll<HTMLElement>('main > .view').forEach((v) => (v.hidden = v.dataset.view !== route.view));
    if (route.view !== 'play') backHash = location.hash || '#/';
    const navKey = route.view === 'engine' ? 'engines' : route.view;
    document.querySelectorAll<HTMLElement>('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey));
    if (route.view !== 'home') landing.leave();
    if (route.view !== 'review') reviewPage.leave();
    if (route.view !== 'puzzles') puzzlesPage.leave();
    if (route.view !== 'play') playApp?.leave();
    explainer?.dispose();
    explainer = null;
    const wasFirst = firstRoute;
    firstRoute = false;

    switch (route.view) {
      case 'home':
        landing.enter(wasFirst && !introSeen() ? playIntro() : undefined);
        break;
      case 'engines':
        renderEnginesIndex($('#view-engines'));
        window.scrollTo({ top: 0 });
        break;
      case 'engine': {
        if (!renderEnginePage($('#view-engine'), route.id)) {
          navigate('#/motores');
          break;
        }
        // Evita recorrer la ficha desde la altura de la vista anterior.
        window.scrollTo({ top: 0, behavior: 'instant' });
        const section = document.querySelector<HTMLElement>('#explainer');
        if (section) explainer = new Explainer(section, route.id, () => Rules.create());
        break;
      }
      case 'review':
        window.scrollTo({ top: 0 });
        void reviewPage.enter();
        break;
      case 'puzzles':
        window.scrollTo({ top: 0 });
        void puzzlesPage.enter();
        break;
      case 'play': {
        window.scrollTo({ top: 0 });
        let open: (opts?: SetupOptions) => void;
        try {
          open = await ensurePlay();
        } catch (e) {
          console.error(e);
          toast(t.play.wasmFailed);
          return;
        }
        playApp?.enter();
        const p = route.params;
        if (p.get('modo') === 'eve') open({ mode: 'eve', white: p.get('blancas') ?? undefined });
        else if (p.get('modo') === 'ciegas') open({ mode: 'blind', rival: p.get('rival') ?? undefined });
        else if (p.get('rival')) open({ mode: 'hve', rival: p.get('rival')! });
        // «Nueva partida» de la cabecera abre siempre el diálogo; «Jugar» solo hasta la primera partida
        else if (p.has('nueva') || !gameStarted) open();
        // Limpia los parámetros para que recargar no vuelva a abrir el diálogo
        if ([...p.keys()].length) history.replaceState(null, '', '#/jugar');
        break;
      }
    }
  });
}


// Service worker: permite instalar la web y jugar sin conexión (solo en la versión compilada)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* sin service worker la web funciona igual, solo que necesita conexión */
    });
  });
}

main();
