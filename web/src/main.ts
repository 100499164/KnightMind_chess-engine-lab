import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource-variable/fraunces/opsz-italic.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles/tokens.css';
import './styles/base.css';
import './styles/board.css';
import './styles/play.css';
import './styles/landing.css';

import { App, type GameConfig } from './app';
import { contentFor } from './data/engines';
import { metaFor } from './engine/meta';
import { Rules, START_FEN } from './engine/rules';
import { LandingPage } from './pages/landing';
import { renderEnginePage, renderEnginesIndex } from './pages/engines';
import { navigate, onRouteChange, type Route } from './router';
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
    toast(`${label} copiado al portapapeles`);
  } catch {
    prompt(label, text);
  }
}

function setupTheme() {
  const select = $<HTMLSelectElement>('#theme');
  const saved = localStorage.getItem('theme') ?? 'walnut';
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
    soundBtn.title = isMuted() ? 'Activar sonido' : 'Silenciar';
  };
  renderSound();
  soundBtn.addEventListener('click', () => {
    setMuted(!isMuted());
    renderSound();
  });
}

interface SetupOptions {
  mode?: 'hve' | 'eve';
  rival?: string;
  white?: string;
}

function setupDialog(app: App) {
  const dialog = $<HTMLDialogElement>('#setup');
  const engines = app.engineList();
  let mode: 'hve' | 'eve' = 'hve';
  let rival = 'alphabeta';
  let color: 'white' | 'black' | 'random' = 'white';

  // Tarjetas de motores
  const cards = $('#engine-cards');
  cards.innerHTML = engines
    .map((e) => {
      const m = metaFor(e.id);
      const dots = Array.from({ length: 7 }, (_, i) => `<i class="${i < m.strength ? 'on' : ''}"></i>`).join('');
      return `<button type="button" class="engine-card" data-engine="${e.id}" style="--engine-accent:${m.accent}">
          <span class="engine-family">${m.family}</span>
          <span class="engine-name">${e.name}</span>
          <span class="engine-desc">${contentFor(e.id)?.tagline ?? e.description}</span>
          <span class="strength" title="Fuerza relativa">${dots}</span>
        </button>`;
    })
    .join('');

  const options = engines.map((e) => `<option value="${e.id}">${e.name}</option>`).join('');
  $<HTMLSelectElement>('#eve-white').innerHTML = options;
  $<HTMLSelectElement>('#eve-black').innerHTML = options;
  $<HTMLSelectElement>('#eve-white').value = 'nnue';
  $<HTMLSelectElement>('#eve-black').value = 'alphazero';

  const movetime = $<HTMLInputElement>('#movetime');
  const renderMovetime = () => ($('#movetime-label').textContent = `${(Number(movetime.value) / 1000).toFixed(1)} s`);
  movetime.addEventListener('input', renderMovetime);
  renderMovetime();

  const render = () => {
    dialog.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    dialog.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== mode));
    cards.querySelectorAll<HTMLElement>('.engine-card').forEach((c) => c.classList.toggle('active', c.dataset.engine === rival));
    $('#color-choice').querySelectorAll<HTMLElement>('[data-color]').forEach((b) => b.classList.toggle('active', b.dataset.color === color));
  };

  dialog.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-mode], [data-engine], [data-color]');
    if (!t) return;
    if (t.dataset.mode) mode = t.dataset.mode as typeof mode;
    if (t.dataset.engine) rival = t.dataset.engine;
    if (t.dataset.color) color = t.dataset.color as typeof color;
    render();
  });

  $('#setup-cancel').addEventListener('click', () => dialog.close());
  $('#setup-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const ms = Number(movetime.value);
    const fen = $<HTMLInputElement>('#start-fen').value.trim() || START_FEN;
    let config: GameConfig;
    if (mode === 'hve') {
      const human = color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : color;
      const engine = { kind: 'engine' as const, engine: rival, movetimeMs: ms };
      config = human === 'white'
        ? { white: { kind: 'human' }, black: engine, startFen: fen }
        : { white: engine, black: { kind: 'human' }, startFen: fen };
    } else {
      config = {
        white: { kind: 'engine', engine: $<HTMLSelectElement>('#eve-white').value, movetimeMs: ms },
        black: { kind: 'engine', engine: $<HTMLSelectElement>('#eve-black').value, movetimeMs: ms },
        startFen: fen,
      };
    }
    dialog.close();
    app.newGame(config);
  });

  render();
  const open = (opts: SetupOptions = {}) => {
    if (opts.mode) mode = opts.mode;
    if (opts.rival && engines.some((e) => e.id === opts.rival)) rival = opts.rival;
    if (opts.white && engines.some((e) => e.id === opts.white)) $<HTMLSelectElement>('#eve-white').value = opts.white;
    render();
    if (!dialog.open) dialog.showModal();
  };
  $('#btn-new').addEventListener('click', () => open());
  $('#gameover-new').addEventListener('click', () => open());
  return open;
}

// ------------------------------------------------------------------ Vista de juego (carga diferida)

let playReady: Promise<(opts?: SetupOptions) => void> | null = null;

function ensurePlay() {
  playReady ??= (async () => {
    const loading = $('#loading');
    loading.classList.remove('hidden');
    try {
      const rules = await Rules.create();
      const app = new App(rules);
      const openSetup = setupDialog(app);
      $('#btn-pgn').addEventListener('click', () => copy(app.pgn(), 'PGN'));
      $('#btn-fen').addEventListener('click', () => copy(app.currentFen(), 'FEN'));
      app.newGame({ white: { kind: 'human' }, black: { kind: 'engine', engine: 'alphabeta', movetimeMs: 1000 }, startFen: START_FEN });
      return openSetup;
    } finally {
      loading.classList.add('hidden');
    }
  })();
  return playReady;
}

// ------------------------------------------------------------------ Rutas

function main() {
  setupTheme();
  const landing = new LandingPage($('#view-home'));
  let firstPlay = true;

  onRouteChange(async (route: Route) => {
    document.querySelectorAll<HTMLElement>('main > .view').forEach((v) => (v.hidden = v.dataset.view !== route.view));
    const navKey = route.view === 'engine' ? 'engines' : route.view;
    document.querySelectorAll<HTMLElement>('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey));
    if (route.view !== 'home') landing.leave();

    switch (route.view) {
      case 'home':
        landing.enter();
        break;
      case 'engines':
        renderEnginesIndex($('#view-engines'));
        window.scrollTo({ top: 0 });
        break;
      case 'engine':
        if (!renderEnginePage($('#view-engine'), route.id)) navigate('#/motores');
        window.scrollTo({ top: 0 });
        break;
      case 'play': {
        window.scrollTo({ top: 0 });
        let open: (opts?: SetupOptions) => void;
        try {
          open = await ensurePlay();
        } catch (e) {
          console.error(e);
          toast('No se pudo cargar el motor WebAssembly');
          return;
        }
        const p = route.params;
        if (p.get('modo') === 'eve') open({ mode: 'eve', white: p.get('blancas') ?? undefined });
        else if (p.get('rival')) open({ mode: 'hve', rival: p.get('rival')! });
        else if (firstPlay) open();
        firstPlay = false;
        // Limpia los parámetros para que recargar no vuelva a abrir el diálogo
        if ([...p.keys()].length) history.replaceState(null, '', '#/jugar');
        break;
      }
    }
  });
}

main();
