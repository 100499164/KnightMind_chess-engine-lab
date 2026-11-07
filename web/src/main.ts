import './style.css';
import { App, type GameConfig } from './app';
import { metaFor } from './engine/meta';
import { Rules, START_FEN } from './engine/rules';
import { isMuted, setMuted } from './ui/sound';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

function toast(text: string) {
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
  const renderSound = () => (soundBtn.textContent = isMuted() ? '🔇' : '🔊');
  renderSound();
  soundBtn.addEventListener('click', () => {
    setMuted(!isMuted());
    renderSound();
  });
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
          <span class="engine-desc">${e.description}</span>
          <span class="strength" title="Fuerza relativa">${dots}</span>
        </button>`;
    })
    .join('');

  const options = engines.map((e) => `<option value="${e.id}">${e.name}</option>`).join('');
  $<HTMLSelectElement>('#eve-white').innerHTML = options;
  $<HTMLSelectElement>('#eve-black').innerHTML = options;
  $<HTMLSelectElement>('#eve-white').value = 'alphabeta';
  $<HTMLSelectElement>('#eve-black').value = 'minimax';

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
  const open = () => dialog.showModal();
  $('#btn-new').addEventListener('click', open);
  $('#gameover-new').addEventListener('click', open);
  return open;
}

async function main() {
  setupTheme();
  const rules = await Rules.create();
  const app = new App(rules);
  const openSetup = setupDialog(app);

  $('#btn-pgn').addEventListener('click', () => copy(app.pgn(), 'PGN'));
  $('#btn-fen').addEventListener('click', () => copy(app.currentFen(), 'FEN'));

  app.newGame({ white: { kind: 'human' }, black: { kind: 'engine', engine: 'alphabeta', movetimeMs: 1000 }, startFen: START_FEN });
  $('#loading').classList.add('hidden');
  openSetup();
}

main().catch((e) => {
  console.error(e);
  $('#loading').textContent = 'No se pudo cargar el motor WebAssembly.';
});
