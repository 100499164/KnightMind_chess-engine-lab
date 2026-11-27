// Diálogo de nueva partida en cuatro pasos: modo y rival, tiempo, ayudas y posición inicial.
import { mascotSvg } from '../brand/mascot';
import { contentFor } from '../data/engines';
import { TRAINING_POSITIONS, type TrainingPosition } from '../data/positions';
import { MAX_ELO, byStrength, eloOf } from '../data/results';
import { metaFor } from '../engine/meta';
import { START_FEN } from '../engine/rules';
import type { EngineDescriptor } from '../engine/types';
import {
  AID_LABELS,
  AID_PRESETS,
  CLOCK_PRESETS,
  clockOf,
  loadSettings,
  saveSettings,
  type Aids,
  type GameSettings,
  type HintBudget,
} from '../game/settings';
import type { GameConfig } from '../app';

export type Mode = 'hve' | 'blind' | 'eve';
type StartKind = 'initial' | 'chess960' | 'training' | 'fen';

export interface SetupOptions {
  mode?: Mode;
  rival?: string;
  white?: string;
}

const STEPS = ['Modo y rival', 'Tiempo', 'Ayudas', 'Posición'] as const;

export class SetupDialog {
  private readonly dialog: HTMLDialogElement;
  private step = 0;
  private mode: Mode = 'hve';
  private rival = 'alphabeta';
  private color: 'white' | 'black' | 'random' = 'white';
  private eveWhite = 'nnue';
  private eveBlack = 'alphazero';
  private start: StartKind = 'initial';
  private training: string = TRAINING_POSITIONS[0].id;
  private fen = '';
  private n960 = Math.floor(Math.random() * 960);
  private settings: GameSettings = loadSettings();

  constructor(
    private readonly engines: EngineDescriptor[],
    /** Convierte una posición de entrenamiento en FEN (las aperturas se guardan como jugadas). */
    private readonly resolveFen: (p: TrainingPosition) => string | null,
    private readonly onStart: (config: GameConfig) => void,
    private readonly chess960Fen: (n: number) => string,
  ) {
    this.dialog = document.querySelector<HTMLDialogElement>('#setup')!;
    this.dialog.innerHTML = this.template();
    this.bind();
    this.render();
  }

  open(opts: SetupOptions = {}) {
    if (opts.mode) this.mode = opts.mode;
    if (opts.rival && this.has(opts.rival)) this.rival = opts.rival;
    if (opts.white && this.has(opts.white)) this.eveWhite = opts.white;
    this.step = 0;
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
  }

  private has(id: string) {
    return this.engines.some((e) => e.id === id);
  }

  // ------------------------------------------------------------------ Plantilla

  private template(): string {
    const cards = byStrength(this.engines, (e) => e.id)
      .map((e) => {
        const m = metaFor(e.id);
        const elo = eloOf(e.id);
        return `<button type="button" class="engine-card" data-engine="${e.id}" style="--engine-accent:${m.accent}">
            <span class="engine-family">${m.family}</span>
            <span class="engine-name">${e.name}</span>
            <span class="engine-desc">${contentFor(e.id)?.tagline ?? e.description}</span>
            <span class="strength" title="Elo relativo en el torneo (aleatorio = 0)">
              <span class="strength-bar"><i style="width:${elo > 0 ? Math.max(3, (elo / MAX_ELO) * 100) : 3}%"></i></span>
              <span class="num">${elo >= 0 ? `${elo} Elo` : '—'}</span>
            </span>
          </button>`;
      })
      .join('');
    const options = this.engines.map((e) => `<option value="${e.id}">${e.name}</option>`).join('');
    const clocks = CLOCK_PRESETS.map(
      (p) => `<button type="button" class="choice" data-clock="${p.id}"><b>${p.label}</b><span>${p.detail}</span></button>`,
    ).join('');
    const aids = (Object.keys(AID_LABELS) as (keyof Aids)[])
      .map((k) => `<label class="switch"><span>${AID_LABELS[k]}</span><input type="checkbox" data-aid="${k}" /></label>`)
      .join('');
    const groups = [...new Set(TRAINING_POSITIONS.map((p) => p.group))]
      .map(
        (g) => `<div class="training-group"><span class="panel-title">${g}</span>${TRAINING_POSITIONS.filter((p) => p.group === g)
          .map((p) => `<button type="button" class="training-item" data-training="${p.id}"><b>${p.title}</b><span>${p.goal}</span></button>`)
          .join('')}</div>`,
      )
      .join('');

    return `
      <form method="dialog" class="setup-form">
        <aside class="setup-aside">
          <h2><span class="setup-mascot">${mascotSvg({ mood: 'focus' })}</span>Nueva partida</h2>
          <ol class="steps">${STEPS.map((s, i) => `<li><button type="button" data-step="${i}"><span class="num">${i + 1}</span>${s}</button></li>`).join('')}</ol>
          <div class="setup-summary" id="setup-summary"></div>
        </aside>

        <div class="setup-main">
          <section class="setup-step" data-panel-step="0">
            <div class="segmented">
              <button type="button" class="seg" data-mode="hve">Contra un motor</button>
              <button type="button" class="seg" data-mode="blind">A ciegas</button>
              <button type="button" class="seg" data-mode="eve">Motor contra motor</button>
            </div>
            <div data-mode-panel="blind">
              <p class="setup-note">Sin tablero ni lista de jugadas: el motor te dice su jugada y tú escribes la tuya. El tablero aparece al terminar.</p>
              <h3>Notación</h3>
              <div class="segmented">
                <button type="button" class="seg" data-notation="es">Española · C A T D R</button>
                <button type="button" class="seg" data-notation="en">Inglesa · N B R Q K</button>
              </div>
              <div class="switch-grid blind-switches">
                <label class="switch"><span>Leer las jugadas en voz alta</span><input type="checkbox" id="blind-voice" /></label>
                <label class="switch"><span>Autocompletar jugadas legales</span><input type="checkbox" id="blind-autocomplete" /></label>
              </div>
            </div>
            <div data-mode-panel="hve blind">
              <h3>Elige rival</h3>
              <div class="engine-cards">${cards}</div>
              <h3>Juegas con</h3>
              <div class="segmented" id="color-choice">
                <button type="button" class="seg" data-color="white">Blancas</button>
                <button type="button" class="seg" data-color="random">Al azar</button>
                <button type="button" class="seg" data-color="black">Negras</button>
              </div>
            </div>
            <div data-mode-panel="eve">
              <div class="eve-grid">
                <label>Blancas<select id="eve-white">${options}</select></label>
                <span class="vs">contra</span>
                <label>Negras<select id="eve-black">${options}</select></label>
              </div>
            </div>
          </section>

          <section class="setup-step" data-panel-step="1">
            <h3>Control de tiempo</h3>
            <div class="choices">${clocks}</div>
            <div class="custom-clock" id="custom-clock">
              <label>Minutos<input type="number" id="clock-min" min="0.5" max="180" step="0.5" /></label>
              <label>Incremento (s)<input type="number" id="clock-inc" min="0" max="60" step="1" /></label>
            </div>
            <div id="movetime-box">
              <h3>Tiempo por jugada del motor <span id="movetime-label" class="num"></span></h3>
              <input type="range" id="movetime" min="100" max="5000" step="100" />
            </div>
            <p class="setup-note" id="clock-note"></p>
          </section>

          <section class="setup-step" data-panel-step="2">
            <h3>Perfil</h3>
            <div class="segmented">
              <button type="button" class="seg" data-aid-preset="training">Entrenamiento</button>
              <button type="button" class="seg" data-aid-preset="tournament">Torneo</button>
            </div>
            <div id="aids-visual">
              <h3>Ayudas visuales</h3>
              <div class="switch-grid">${aids}</div>
            </div>
            <h3>Durante la partida</h3>
            <div class="switch-grid">
              <label class="switch"><span>Permitir deshacer</span><input type="checkbox" id="allow-undo" /></label>
            </div>
            <h3>Pistas por partida</h3>
            <div class="segmented" id="hints-choice">
              <button type="button" class="seg" data-hints="0">Ninguna</button>
              <button type="button" class="seg" data-hints="3">Tres</button>
              <button type="button" class="seg" data-hints="-1">Ilimitadas</button>
            </div>
          </section>

          <section class="setup-step" data-panel-step="3">
            <div class="segmented">
              <button type="button" class="seg" data-start="initial">Posición inicial</button>
              <button type="button" class="seg" data-start="chess960">Chess960</button>
              <button type="button" class="seg" data-start="training">Entrenamiento</button>
              <button type="button" class="seg" data-start="fen">FEN</button>
            </div>
            <div data-start-panel="chess960">
              <p class="setup-note">Las piezas de la primera fila se colocan al azar (alfiles en colores opuestos y el rey entre las torres): 960 posiciones posibles y nada de teoría de aperturas. Para enrocar, lleva el rey sobre la torre.</p>
              <div class="c960">
                <label>Posición nº<input type="number" id="n960" min="0" max="959" step="1" /></label>
                <button type="button" class="btn" id="n960-random">Otra al azar</button>
              </div>
              <div class="c960-rank" id="c960-rank" aria-label="Primera fila"></div>
            </div>
            <div data-start-panel="training" class="training-list">${groups}</div>
            <div data-start-panel="fen">
              <h3>Posición en notación FEN</h3>
              <input type="text" id="start-fen" placeholder="${START_FEN}" spellcheck="false" />
            </div>
          </section>

          <footer class="setup-actions">
            <button type="button" class="btn ghost" id="setup-cancel">Cancelar</button>
            <span class="spacer"></span>
            <button type="button" class="btn" id="setup-back">Atrás</button>
            <button type="button" class="btn" id="setup-next">Siguiente</button>
            <button type="submit" class="btn primary">Empezar partida</button>
          </footer>
        </div>
      </form>`;
  }

  // ------------------------------------------------------------------ Eventos

  private bind() {
    const d = this.dialog;
    d.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>(
        '[data-step], [data-mode], [data-engine], [data-color], [data-clock], [data-aid-preset], [data-hints], [data-start], [data-training], [data-notation]',
      );
      if (!t) return;
      const ds = t.dataset;
      if (ds.step !== undefined) this.step = Number(ds.step);
      if (ds.mode) this.mode = ds.mode as Mode;
      if (ds.engine) this.rival = ds.engine;
      if (ds.color) this.color = ds.color as typeof this.color;
      if (ds.clock) this.settings.clockPreset = ds.clock;
      if (ds.aidPreset) this.settings.aids = { ...AID_PRESETS[ds.aidPreset as 'training' | 'tournament'] };
      if (ds.hints) this.settings.hints = Number(ds.hints) as HintBudget;
      if (ds.start) this.start = ds.start as StartKind;
      if (ds.training) this.training = ds.training;
      if (ds.notation) this.settings.blind.notation = ds.notation as 'es' | 'en';
      this.render();
    });
    d.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.aid) this.settings.aids[t.dataset.aid as keyof Aids] = t.checked;
      if (t.id === 'allow-undo') this.settings.allowUndo = t.checked;
      if (t.id === 'blind-voice') this.settings.blind.voice = t.checked;
      if (t.id === 'blind-autocomplete') this.settings.blind.autocomplete = t.checked;
      if (t.id === 'eve-white') this.eveWhite = t.value;
      if (t.id === 'eve-black') this.eveBlack = t.value;
      if (t.id === 'clock-min') this.settings.customClock.baseMs = Math.max(0.5, Number(t.value) || 5) * 60_000;
      if (t.id === 'clock-inc') this.settings.customClock.incMs = Math.max(0, Number(t.value) || 0) * 1000;
      this.render();
    });
    d.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id === 'movetime') this.settings.movetimeMs = Number(t.value);
      if (t.id === 'start-fen') this.fen = t.value;
      if (t.id === 'n960') {
        this.n960 = Math.max(0, Math.min(959, Math.floor(Number(t.value) || 0)));
        this.renderRank();
      }
      this.renderSummary();
      this.q('#movetime-label').textContent = `${(this.settings.movetimeMs / 1000).toFixed(1)} s`;
    });
    this.q('#setup-cancel').addEventListener('click', () => d.close());
    this.q('#setup-back').addEventListener('click', () => this.go(-1));
    this.q('#setup-next').addEventListener('click', () => this.go(1));
    this.q('#n960-random').addEventListener('click', () => {
      this.n960 = Math.floor(Math.random() * 960);
      this.render();
    });
    this.q('form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
  }

  private go(delta: number) {
    this.step = Math.max(0, Math.min(STEPS.length - 1, this.step + delta));
    this.render();
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.dialog.querySelector<T>(sel)!;
  }

  private all(sel: string): HTMLElement[] {
    return [...this.dialog.querySelectorAll<HTMLElement>(sel)];
  }

  // ------------------------------------------------------------------ Render

  private render() {
    const s = this.settings;
    this.all('[data-step]').forEach((b) => b.classList.toggle('active', Number(b.dataset.step) === this.step));
    this.all('[data-panel-step]').forEach((p) => (p.hidden = Number(p.dataset.panelStep) !== this.step));
    this.all('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === this.mode));
    this.all('[data-mode-panel]').forEach((p) => (p.hidden = !p.dataset.modePanel!.split(' ').includes(this.mode)));
    this.all('[data-notation]').forEach((b) => b.classList.toggle('active', b.dataset.notation === s.blind.notation));
    this.q<HTMLInputElement>('#blind-voice').checked = s.blind.voice;
    this.q<HTMLInputElement>('#blind-autocomplete').checked = s.blind.autocomplete;
    // A ciegas no hay tablero: las ayudas visuales no aplican
    this.q('#aids-visual').hidden = this.mode === 'blind';
    this.all('[data-engine]').forEach((c) => c.classList.toggle('active', c.dataset.engine === this.rival));
    this.all('[data-color]').forEach((b) => b.classList.toggle('active', b.dataset.color === this.color));
    this.q<HTMLSelectElement>('#eve-white').value = this.eveWhite;
    this.q<HTMLSelectElement>('#eve-black').value = this.eveBlack;

    this.all('[data-clock]').forEach((b) => b.classList.toggle('active', b.dataset.clock === s.clockPreset));
    this.q('#custom-clock').hidden = s.clockPreset !== 'custom';
    this.q<HTMLInputElement>('#clock-min').value = String(s.customClock.baseMs / 60_000);
    this.q<HTMLInputElement>('#clock-inc').value = String(s.customClock.incMs / 1000);
    this.q('#movetime-box').hidden = clockOf(s) !== null;
    this.q<HTMLInputElement>('#movetime').value = String(s.movetimeMs);
    this.q('#movetime-label').textContent = `${(s.movetimeMs / 1000).toFixed(1)} s`;
    this.q('#clock-note').textContent = clockOf(s)
      ? 'Con reloj, los motores reparten su tiempo: unas 1/30 partes de lo que les queda más el incremento.'
      : 'Sin reloj nadie pierde por tiempo; el motor piensa siempre lo mismo.';

    const preset = (Object.keys(AID_PRESETS) as ('training' | 'tournament')[]).find((k) =>
      (Object.keys(s.aids) as (keyof Aids)[]).every((a) => s.aids[a] === AID_PRESETS[k][a]),
    );
    this.all('[data-aid-preset]').forEach((b) => b.classList.toggle('active', b.dataset.aidPreset === preset));
    this.all('[data-aid]').forEach((i) => ((i as HTMLInputElement).checked = s.aids[i.dataset.aid as keyof Aids]));
    this.q<HTMLInputElement>('#allow-undo').checked = s.allowUndo;
    this.all('[data-hints]').forEach((b) => b.classList.toggle('active', Number(b.dataset.hints) === s.hints));

    this.all('[data-start]').forEach((b) => b.classList.toggle('active', b.dataset.start === this.start));
    this.all('[data-start-panel]').forEach((p) => (p.hidden = p.dataset.startPanel !== this.start));
    this.all('[data-training]').forEach((b) => b.classList.toggle('active', b.dataset.training === this.training));
    this.q<HTMLInputElement>('#n960').value = String(this.n960);
    this.renderRank();

    this.q('#setup-back').hidden = this.step === 0;
    this.q('#setup-next').hidden = this.step === STEPS.length - 1;
    this.renderSummary();
  }

  /** Vista previa de la primera fila blanca de la posición de Chess960 elegida. */
  private renderRank() {
    const rank = this.chess960Fen(this.n960).split('/')[7].split(' ')[0];
    this.q('#c960-rank').innerHTML = [...rank]
      .map((p, i) => `<span class="c960-sq ${i % 2 ? 'light' : 'dark'}"><img src="${import.meta.env.BASE_URL}pieces/cburnett/w${p}.svg" alt="${p}" /></span>`)
      .join('');
    this.renderSummary();
  }

  private renderSummary() {
    const s = this.settings;
    const name = (id: string) => this.engines.find((e) => e.id === id)?.name ?? id;
    const clock = CLOCK_PRESETS.find((p) => p.id === s.clockPreset)!;
    const clockText = s.clockPreset === 'custom'
      ? `${(s.customClock.baseMs / 60_000).toLocaleString('es-ES')} + ${s.customClock.incMs / 1000}`
      : clock.clock ? `${clock.label} · ${clock.detail}` : `${(s.movetimeMs / 1000).toFixed(1)} s por jugada`;
    const who = this.mode === 'eve'
      ? `${name(this.eveWhite)} contra ${name(this.eveBlack)}`
      : `Tú contra ${name(this.rival)}${this.mode === 'blind' ? ', a ciegas' : ''}`;
    const onAids = Object.values(s.aids).filter(Boolean).length;
    const start = this.start === 'training'
      ? TRAINING_POSITIONS.find((p) => p.id === this.training)?.title
      : this.start === 'fen' ? 'FEN personalizada' : this.start === 'chess960' ? `Chess960 nº ${this.n960}` : 'Posición inicial';
    this.q('#setup-summary').innerHTML = `
      <dl>
        <div><dt>Partida</dt><dd>${who}</dd></div>
        <div><dt>Tiempo</dt><dd>${clockText}</dd></div>
        <div><dt>Ayudas</dt><dd>${this.mode === 'blind' ? `notación ${s.blind.notation === 'es' ? 'española' : 'inglesa'}${s.blind.voice ? ' · voz' : ''}` : `${onAids} de 7`} · ${s.allowUndo ? 'con' : 'sin'} deshacer · ${s.hints === -1 ? 'pistas ilimitadas' : s.hints === 0 ? 'sin pistas' : `${s.hints} pistas`}</dd></div>
        <div><dt>Posición</dt><dd>${start}</dd></div>
      </dl>`;
  }

  // ------------------------------------------------------------------ Empezar

  private submit() {
    const s = this.settings;
    let startFen = START_FEN;
    let goal: { title: string; text: string } | undefined;
    if (this.start === 'fen' && this.fen.trim()) startFen = this.fen.trim();
    if (this.start === 'chess960') {
      startFen = this.chess960Fen(this.n960);
      goal = { title: `Chess960 · nº ${this.n960}`, text: 'Mismas reglas, otra primera fila. Para enrocar, lleva el rey sobre la torre.' };
    }
    if (this.start === 'training') {
      const p = TRAINING_POSITIONS.find((x) => x.id === this.training)!;
      startFen = this.resolveFen(p) ?? START_FEN;
      goal = { title: p.title, text: p.goal };
    }
    saveSettings(s);
    const engine = (id: string) => ({ kind: 'engine' as const, engine: id, movetimeMs: s.movetimeMs });
    let config: GameConfig;
    if (this.mode !== 'eve') {
      // En las posiciones de entrenamiento juegas con el bando al que le toca mover
      const stm = startFen.split(' ')[1] === 'b' ? 'black' : 'white';
      const pick = this.color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : this.color;
      const human = this.start === 'training' ? stm : pick;
      config = human === 'white'
        ? { white: { kind: 'human' }, black: engine(this.rival), startFen, settings: structuredClone(s), goal }
        : { white: engine(this.rival), black: { kind: 'human' }, startFen, settings: structuredClone(s), goal };
      config.blind = this.mode === 'blind';
    } else {
      config = { white: engine(this.eveWhite), black: engine(this.eveBlack), startFen, settings: structuredClone(s), goal };
    }
    if (this.start === 'chess960') config.variant = 'chess960';
    this.dialog.close();
    this.onStart(config);
  }
}
