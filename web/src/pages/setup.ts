// Diálogo de nueva partida en cuatro pasos: modo y rival, tiempo, ayudas y posición inicial.
import { fmt, t } from '../i18n';
import { mascotSvg } from '../brand/mascot';
import { rankOf } from '../data/engines';
import { aidsPreview, clockDial, colorIcon, positionPreview, rivalShowcase } from '../ui/setup-visuals';
import { diagramSvg } from '../ui/diagram';
import { DIAGRAMS } from '../data/diagrams';
import { TRAINING_POSITIONS, type TrainingPosition } from '../data/positions';
import { byStrength, eloOf } from '../data/results';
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

const STEPS = t.setup.steps;
/** Última elección de modo, rivales y color: el diálogo vuelve a abrirse con ella. */
const CHOICE_KEY = 'km-setup-choice';
interface Choice {
  mode: Mode;
  rival: string;
  color: 'white' | 'black' | 'random';
  eveWhite: string;
  eveBlack: string;
}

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
    /** Se llama al cerrar sin empezar (Cancelar o Escape). */
    private readonly onCancel: () => void = () => {},
  ) {
    this.dialog = document.querySelector<HTMLDialogElement>('#setup')!;
    this.loadChoice();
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

  /** Recupera la última elección; lo que no encaje (un motor que ya no existe…) se queda por defecto. */
  private loadChoice() {
    let c: Partial<Choice> = {};
    try {
      c = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? '{}') ?? {};
    } catch {
      return;
    }
    if (c.mode === 'hve' || c.mode === 'blind' || c.mode === 'eve') this.mode = c.mode;
    if (c.color === 'white' || c.color === 'black' || c.color === 'random') this.color = c.color;
    if (typeof c.rival === 'string' && this.has(c.rival)) this.rival = c.rival;
    if (typeof c.eveWhite === 'string' && this.has(c.eveWhite)) this.eveWhite = c.eveWhite;
    if (typeof c.eveBlack === 'string' && this.has(c.eveBlack)) this.eveBlack = c.eveBlack;
  }

  private saveChoice() {
    const c: Choice = { mode: this.mode, rival: this.rival, color: this.color, eveWhite: this.eveWhite, eveBlack: this.eveBlack };
    try {
      localStorage.setItem(CHOICE_KEY, JSON.stringify(c));
    } catch {
      /* sin almacenamiento: la próxima vez se abre con los valores por defecto */
    }
  }

  // ------------------------------------------------------------------ Plantilla

  private template(): string {
    // Lista compacta de rivales; el elegido se muestra en grande al lado (#rival-show)
    const cards = byStrength(this.engines, (e) => e.id)
      .map((e) => {
        const elo = eloOf(e.id);
        return `<button type="button" class="engine-card" data-engine="${e.id}" style="--engine-accent:${metaFor(e.id).accent}">
            <span class="ec-rank">${rankOf(e.id) ?? ''}</span>
            <span class="engine-name">${e.name}</span>
            <span class="ec-elo num" title="${t.setup.strengthTitle}">${elo >= 0 ? elo : '—'}</span>
          </button>`;
      })
      .join('');
    const options = this.engines.map((e) => `<option value="${e.id}">${e.name}</option>`).join('');
    const clocks = CLOCK_PRESETS.map(
      (p) => `<button type="button" class="choice" data-clock="${p.id}">${clockDial(p)}<b>${p.label}</b><span>${p.detail}</span></button>`,
    ).join('');
    const aids = (Object.keys(AID_LABELS) as (keyof Aids)[])
      .map((k) => `<label class="switch"><span>${AID_LABELS[k]}</span><input type="checkbox" data-aid="${k}" /></label>`)
      .join('');
    const groups = [...new Set(TRAINING_POSITIONS.map((p) => p.group))]
      .map(
        (g) => `<div class="training-group"><span class="panel-title">${t.positions.groups[g]}</span>${TRAINING_POSITIONS.filter((p) => p.group === g)
          .map((p) => `<button type="button" class="training-item" data-training="${p.id}"><b>${p.title}</b><span>${p.goal}</span></button>`)
          .join('')}</div>`,
      )
      .join('');

    return `
      <form method="dialog" class="setup-form">
        <aside class="setup-aside">
          <h2 tabindex="-1" autofocus><span class="setup-mascot">${mascotSvg({ mood: 'focus' })}</span>${t.setup.title}</h2>
          <ol class="steps">${STEPS.map((s, i) => `<li><button type="button" data-step="${i}"><span class="num">${i + 1}</span>${s}</button></li>`).join('')}</ol>
          <div class="setup-summary" id="setup-summary"></div>
        </aside>

        <div class="setup-main">
          <section class="setup-step" data-panel-step="0">
            <div class="segmented">
              <button type="button" class="seg" data-mode="hve">${t.setup.modeHve}</button>
              <button type="button" class="seg" data-mode="blind">${t.setup.modeBlind}</button>
              <button type="button" class="seg" data-mode="eve">${t.setup.modeEve}</button>
            </div>
            <div data-mode-panel="blind">
              <p class="setup-note">${t.setup.blindNote}</p>
              <h3>${t.setup.notation}</h3>
              <div class="segmented">
                <button type="button" class="seg" data-notation="es">${t.setup.notationEs}</button>
                <button type="button" class="seg" data-notation="en">${t.setup.notationEn}</button>
              </div>
              <div class="switch-grid blind-switches">
                <label class="switch"><span>${t.setup.voice}</span><input type="checkbox" id="blind-voice" /></label>
                <label class="switch"><span>${t.setup.autocomplete}</span><input type="checkbox" id="blind-autocomplete" /></label>
              </div>
            </div>
            <div data-mode-panel="hve blind">
              <h3>${t.setup.chooseRival}</h3>
              <div class="rival-pick">
                <div class="engine-cards">${cards}</div>
                <div class="rival-show" id="rival-show" aria-live="polite"></div>
              </div>
              <h3>${t.setup.playAs}</h3>
              <div class="color-choice" id="color-choice">
                <button type="button" class="color-btn" data-color="white">${colorIcon('white')}<span>${t.common.white}</span></button>
                <button type="button" class="color-btn" data-color="random">${colorIcon('random')}<span>${t.setup.random}</span></button>
                <button type="button" class="color-btn" data-color="black">${colorIcon('black')}<span>${t.common.black}</span></button>
              </div>
            </div>
            <div data-mode-panel="eve">
              <div class="eve-grid">
                <label>${t.common.white}<select id="eve-white">${options}</select></label>
                <span class="vs">${t.common.vs}</span>
                <label>${t.common.black}<select id="eve-black">${options}</select></label>
                <div class="eve-show" id="eve-show-white"></div>
                <span></span>
                <div class="eve-show" id="eve-show-black"></div>
              </div>
            </div>
          </section>

          <section class="setup-step" data-panel-step="1">
            <h3>${t.setup.clock}</h3>
            <div class="choices">${clocks}</div>
            <div class="custom-clock" id="custom-clock">
              <label>${t.setup.minutes}<input type="number" id="clock-min" min="0.5" max="180" step="0.5" /></label>
              <label>${t.setup.increment}<input type="number" id="clock-inc" min="0" max="60" step="1" /></label>
            </div>
            <div id="movetime-box">
              <h3>${t.setup.movetime} <span id="movetime-label" class="num"></span></h3>
              <input type="range" id="movetime" min="100" max="5000" step="100" />
            </div>
            <p class="setup-note" id="clock-note"></p>
          </section>

          <section class="setup-step" data-panel-step="2">
            <div class="aids-layout"><div>
            <h3>${t.setup.profile}</h3>
            <div class="segmented">
              <button type="button" class="seg" data-aid-preset="training">${t.setup.training}</button>
              <button type="button" class="seg" data-aid-preset="tournament">${t.setup.tournament}</button>
            </div>
            <div id="aids-visual">
              <h3>${t.setup.visualAids}</h3>
              <div class="switch-grid">${aids}</div>
            </div>
            <h3>${t.setup.duringGame}</h3>
            <div class="switch-grid">
              <label class="switch"><span>${t.setup.allowUndo}</span><input type="checkbox" id="allow-undo" /></label>
            </div>
            <h3>${t.setup.hintsPerGame}</h3>
            <div class="segmented" id="hints-choice">
              <button type="button" class="seg" data-hints="0">${t.setup.hintsNone}</button>
              <button type="button" class="seg" data-hints="3">${t.setup.hintsThree}</button>
              <button type="button" class="seg" data-hints="-1">${t.setup.hintsUnlimited}</button>
            </div>
            </div>
            <figure class="aids-preview" id="aids-preview-box"><div id="aids-preview"></div><figcaption>${t.setup.previewCaption}</figcaption></figure>
            </div>
          </section>

          <section class="setup-step" data-panel-step="3">
            <div class="start-layout"><div>
            <div class="segmented">
              <button type="button" class="seg" data-start="initial">${t.setup.startInitial}</button>
              <button type="button" class="seg" data-start="chess960">Chess960</button>
              <button type="button" class="seg" data-start="training">${t.setup.training}</button>
              <button type="button" class="seg" data-start="fen">FEN</button>
            </div>
            <div data-start-panel="chess960">
              <p class="setup-note">${t.setup.c960Note}</p>
              <div class="c960">
                <label>${t.setup.c960Number}<input type="number" id="n960" min="0" max="959" step="1" /></label>
                <button type="button" class="btn" id="n960-random">${t.setup.c960Random}</button>
              </div>
            </div>
            <div data-start-panel="training" class="training-list">${groups}</div>
            <div data-start-panel="fen">
              <h3>${t.setup.fenTitle}</h3>
              <input type="text" id="start-fen" placeholder="${START_FEN}" spellcheck="false" />
            </div>
            </div>
            <div id="start-preview"></div>
            </div>
          </section>

          <footer class="setup-actions">
            <button type="button" class="btn ghost" id="setup-cancel">${t.setup.cancel}</button>
            <span class="spacer"></span>
            <button type="button" class="btn" id="setup-back">${t.setup.back}</button>
            <button type="button" class="btn" id="setup-next">${t.setup.next}</button>
            <button type="submit" class="btn primary">${t.setup.start}</button>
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
      if (t.id === 'start-fen') {
        this.fen = t.value;
        this.renderStartPreview();
      }
      if (t.id === 'n960') {
        this.n960 = Math.max(0, Math.min(959, Math.floor(Number(t.value) || 0)));
        this.renderStartPreview();
      }
      this.renderSummary();
      this.q('#movetime-label').textContent = `${fmt(this.settings.movetimeMs / 1000, 1)} s`;
    });
    this.q('#setup-cancel').addEventListener('click', () => {
      d.close();
      this.onCancel();
    });
    // Escape cierra el diálogo nativo: cuenta como cancelar
    d.addEventListener('cancel', () => this.onCancel());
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
    this.q('#rival-show').innerHTML = rivalShowcase(this.rival, rankOf(this.rival));
    this.q('#eve-show-white').innerHTML = this.eveCard(this.eveWhite);
    this.q('#eve-show-black').innerHTML = this.eveCard(this.eveBlack);

    this.all('[data-clock]').forEach((b) => b.classList.toggle('active', b.dataset.clock === s.clockPreset));
    this.q('#custom-clock').hidden = s.clockPreset !== 'custom';
    this.q<HTMLInputElement>('#clock-min').value = String(s.customClock.baseMs / 60_000);
    this.q<HTMLInputElement>('#clock-inc').value = String(s.customClock.incMs / 1000);
    this.q('#movetime-box').hidden = clockOf(s) !== null;
    this.q<HTMLInputElement>('#movetime').value = String(s.movetimeMs);
    this.q('#movetime-label').textContent = `${fmt(s.movetimeMs / 1000, 1)} s`;
    this.q('#clock-note').textContent = clockOf(s)
      ? t.setup.clockNoteOn
      : t.setup.clockNoteOff;

    const preset = (Object.keys(AID_PRESETS) as ('training' | 'tournament')[]).find((k) =>
      (Object.keys(s.aids) as (keyof Aids)[]).every((a) => s.aids[a] === AID_PRESETS[k][a]),
    );
    this.all('[data-aid-preset]').forEach((b) => b.classList.toggle('active', b.dataset.aidPreset === preset));
    this.all('[data-aid]').forEach((i) => ((i as HTMLInputElement).checked = s.aids[i.dataset.aid as keyof Aids]));
    this.q<HTMLInputElement>('#allow-undo').checked = s.allowUndo;
    this.all('[data-hints]').forEach((b) => b.classList.toggle('active', Number(b.dataset.hints) === s.hints));
    this.q('#aids-preview-box').hidden = this.mode === 'blind';
    this.q('#aids-preview').innerHTML = aidsPreview(s.aids);

    this.all('[data-start]').forEach((b) => b.classList.toggle('active', b.dataset.start === this.start));
    this.all('[data-start-panel]').forEach((p) => (p.hidden = p.dataset.startPanel !== this.start));
    this.all('[data-training]').forEach((b) => b.classList.toggle('active', b.dataset.training === this.training));
    this.q<HTMLInputElement>('#n960').value = String(this.n960);
    this.renderStartPreview();

    this.q('#setup-back').hidden = this.step === 0;
    this.q('#setup-next').hidden = this.step === STEPS.length - 1;
    this.renderSummary();
  }

  /** Rival de una partida motor contra motor: su diagrama pequeño, el nombre en su color y el Elo. */
  private eveCard(id: string): string {
    const d = DIAGRAMS[id];
    const name = this.engines.find((e) => e.id === id)?.name ?? id;
    const elo = eloOf(id);
    return `<div style="--engine-accent:${metaFor(id).accent}">${d ? diagramSvg(d.fen, d.mini ?? d.arrows, name) : ''}
      <b>${name}</b><span class="num">${elo >= 0 ? `${elo} Elo` : ''}</span></div>`;
  }

  /** Tablero de la posición con la que empezará la partida. */
  private renderStartPreview() {
    let fen = START_FEN;
    let label = t.setup.startInitial;
    if (this.start === 'chess960') {
      fen = this.chess960Fen(this.n960);
      label = t.setup.c960Label(this.n960);
    } else if (this.start === 'training') {
      const p = TRAINING_POSITIONS.find((x) => x.id === this.training)!;
      fen = this.resolveFen(p) ?? START_FEN;
      label = p.title;
    } else if (this.start === 'fen') {
      // Solo se dibuja si la colocación tiene pinta de FEN (8 filas); si no, se queda la inicial
      const placement = this.fen.trim().split(' ')[0] ?? '';
      if (placement.split('/').length === 8) fen = this.fen.trim();
      label = t.setup.customFen;
    }
    this.q('#start-preview').innerHTML = positionPreview(fen, label);
  }


  private renderSummary() {
    const s = this.settings;
    const name = (id: string) => this.engines.find((e) => e.id === id)?.name ?? id;
    const clock = CLOCK_PRESETS.find((p) => p.id === s.clockPreset)!;
    const clockText = s.clockPreset === 'custom'
      ? `${fmt(s.customClock.baseMs / 60_000, s.customClock.baseMs % 60_000 ? 1 : 0)} + ${s.customClock.incMs / 1000}`
      : clock.clock ? `${clock.label} · ${clock.detail}` : t.setup.perMove(fmt(s.movetimeMs / 1000, 1));
    const who = this.mode === 'eve'
      ? `${name(this.eveWhite)} ${t.common.vs} ${name(this.eveBlack)}`
      : t.setup.youVs(name(this.rival), this.mode === 'blind');
    const onAids = Object.values(s.aids).filter(Boolean).length;
    const start = this.start === 'training'
      ? TRAINING_POSITIONS.find((p) => p.id === this.training)?.title
      : this.start === 'fen' ? t.setup.customFen : this.start === 'chess960' ? t.setup.c960Label(this.n960) : t.setup.startInitial;
    this.q('#setup-summary').innerHTML = `
      <dl>
        <div><dt>${t.setup.sumGame}</dt><dd>${who}</dd></div>
        <div><dt>${t.setup.sumTime}</dt><dd>${clockText}</dd></div>
        <div><dt>${t.setup.sumAids}</dt><dd>${this.mode === 'blind' ? t.setup.sumBlind(s.blind.notation === 'es', s.blind.voice) : t.setup.sumAidsOn(onAids)} · ${t.setup.sumUndo(s.allowUndo)} · ${t.setup.sumHints(s.hints)}</dd></div>
        <div><dt>${t.setup.sumStart}</dt><dd>${start}</dd></div>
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
      goal = { title: t.setup.c960GoalTitle(this.n960), text: t.setup.c960Goal };
    }
    if (this.start === 'training') {
      const p = TRAINING_POSITIONS.find((x) => x.id === this.training)!;
      startFen = this.resolveFen(p) ?? START_FEN;
      goal = { title: p.title, text: p.goal };
    }
    saveSettings(s);
    this.saveChoice();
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
