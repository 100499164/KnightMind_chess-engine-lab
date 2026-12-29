// El estudio de "Míralo pensar": un recorrido guiado por pasos sobre una posición que se puede cambiar
// jugando en el tablero. Cada motor aporta su guion (explainers/scripts); el estudio pone el tablero, los
// pasos numerados, la narración de la mascota, el escenario y la línea de tiempo.
import { t } from '../i18n';
import { Board, type ArrowKind, type HeatCell } from '../board/board';
import { EngineClient } from '../engine/client';
import { START_FEN, type Rules } from '../engine/rules';
import { mascotSvg, setMood, type Mood } from '../brand/mascot';

export interface Preset {
  label: string;
  fen?: string;
  moves?: string;
}

export interface StudioContext {
  fen: string;
  rules: Rules;
  client: EngineClient;
}

export interface BoardView {
  arrows?: { uci: string; kind: ArrowKind; weight?: number }[];
  heat?: HeatCell[];
  badge?: { sq: number; html: string } | null;
}

export interface Step<D> {
  title: string;
  /** Pasos animados: número de fotogramas (la línea de tiempo muestra un deslizador). */
  frames?: (data: D) => number;
  narrate: (data: D, frame: number) => { text: string; mood?: Mood };
  render: (data: D, frame: number, stage: HTMLElement, ctx: StudioContext) => void;
  board?: (data: D, frame: number, ctx: StudioContext) => BoardView;
}

export interface Script<D> {
  presets: Preset[];
  initial: number;
  load: (ctx: StudioContext) => Promise<D>;
  steps: Step<D>[];
  /** Leyenda común del escenario (elegida / considerada / descartada) o propia. */
  legend?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScript = Script<any>;

const SCRIPTS: Record<string, () => Promise<{ script: AnyScript }>> = {
  random: () => import('./scripts/random'),
  greedy: () => import('./scripts/greedy'),
  policy: () => import('./scripts/policy'),
  minimax: () => import('./scripts/minimax'),
  mcts: () => import('./scripts/mcts'),
  alphazero: () => import('./scripts/alphazero'),
  pns: () => import('./scripts/pns'),
  alphabeta: () => import('./scripts/alphabeta'),
  evolved: () => import('./scripts/evolved'),
  nnue: () => import('./scripts/nnue'),
};

const COPY = t.explain.engines as Record<string, { title: string; lead: string }>;

export const hasExplainer = (engineId: string) => engineId in SCRIPTS && engineId in COPY;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Marcador de la sección; `Explainer` la rellena cuando entra en pantalla. */
export function explainerSection(engineId: string): string {
  if (!hasExplainer(engineId)) return '';
  const copy = COPY[engineId];
  return `<section class="container explainer" id="explainer" aria-labelledby="explainer-title">
      <header class="explainer-head">
        <span class="eyebrow">${t.explain.eyebrow}</span>
        <h2 class="display" id="explainer-title">${copy.title}</h2>
        <p class="section-lead">${copy.lead}</p>
      </header>
      <div class="studio" data-engine="${engineId}"></div>
    </section>`;
}

const FRAME_MS = 700;
const STEP_MS = 4200;

export class Explainer {
  private readonly root: HTMLElement;
  private script: AnyScript | null = null;
  private client: EngineClient | null = null;
  private rules: Rules | null = null;
  private board: Board | null = null;
  private observer: IntersectionObserver | null = null;
  private data: unknown = null;
  private step = 0;
  private frame = 0;
  private timer = 0;
  /** 'frames': anima solo el paso actual; 'tour': recorre todos los pasos. */
  private playing: 'frames' | 'tour' | null = null;
  private token = 0;
  private disposed = false;

  constructor(
    section: HTMLElement,
    private readonly engineId: string,
    private readonly makeRules: () => Promise<Rules>,
  ) {
    this.root = section.querySelector<HTMLElement>('.studio')!;
    // El worker con los motores pesa: se crea solo cuando la sección se acerca a la pantalla
    if ('IntersectionObserver' in window) {
      this.observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            this.observer?.disconnect();
            void this.start();
          }
        },
        { rootMargin: '300px' },
      );
      this.observer.observe(section);
    } else {
      void this.start();
    }
  }

  dispose() {
    this.disposed = true;
    this.observer?.disconnect();
    this.stop();
    this.client?.dispose();
    this.client = null;
  }

  private async start() {
    const [{ script }, rules] = await Promise.all([SCRIPTS[this.engineId](), this.makeRules()]);
    if (this.disposed) return;
    this.script = script;
    this.rules = rules;
    this.root.innerHTML = this.layout(script);
    this.board = new Board(this.q('.explainer-board'), { onMove: (uci) => this.onMove(uci) });
    this.bind();
    this.client = new EngineClient();
    this.loadPreset(script.presets[script.initial]);
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.root.querySelector<T>(sel)!;
  }

  // ---------------------------------------------------------------- Maquetación

  private layout(script: AnyScript): string {
    const presets = script.presets
      .map((p, i) => `<button type="button" class="chip" data-preset="${i}" aria-pressed="false">${p.label}</button>`)
      .join('');
    const steps = script.steps
      .map(
        (s, i) => `<li><button type="button" class="studio-step" role="tab" id="studio-step-${i}" aria-controls="studio-stage"
          aria-selected="false" data-step="${i}"><span class="num">${i + 1}</span><span class="studio-step-label">${s.title}</span></button></li>`,
      )
      .join('');
    const legend =
      script.legend ??
      `<span class="xv-key chosen"><i></i>${t.explain.legend.chosen}</span><span class="xv-key considered"><i></i>${t.explain.legend.considered}</span><span class="xv-key discarded"><i></i>${t.explain.legend.discarded}</span>`;
    return `
      <div class="studio-grid">
        <div class="studio-position">
          <div class="board-frame"><div class="explainer-board"></div></div>
          <div class="explainer-presets" role="group" aria-label="${t.explain.presetsLabel}">${presets}
            <button type="button" class="chip ghost" data-undo>${t.explain.undo}</button>
          </div>
          <p class="explainer-hint">${t.explain.hint}</p>
        </div>
        <div class="studio-script panel" tabindex="-1">
          <ol class="studio-steps" role="tablist" aria-label="${t.explain.stepsLabel}">${steps}</ol>
          <div class="studio-narration">
            ${mascotSvg({ mood: 'think', className: 'studio-mascot', compact: true })}
            <p class="studio-say" aria-live="polite"></p>
          </div>
          <div class="studio-stage" id="studio-stage" role="tabpanel"></div>
          <p class="xv-legend studio-legend">${legend}</p>
          <div class="studio-timeline">
            <button type="button" class="btn icon" data-act="prev" aria-label="${t.explain.prevStep}">◀</button>
            <button type="button" class="btn icon primary" data-act="play" aria-label="${t.explain.play}">▶</button>
            <button type="button" class="btn icon" data-act="next" aria-label="${t.explain.nextStep}">▶|</button>
            <input type="range" class="studio-scrub" min="0" max="0" value="0" aria-label="${t.explain.frame}" />
            <span class="studio-count"></span>
          </div>
        </div>
      </div>`;
  }

  private bind() {
    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) =>
      b.addEventListener('click', () => this.loadPreset(this.script!.presets[Number(b.dataset.preset)], b)),
    );
    this.q('[data-undo]').addEventListener('click', () => {
      if (this.rules?.undo()) this.positionChanged();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) =>
      b.addEventListener('click', () => {
        this.stop();
        this.goTo(Number(b.dataset.step));
      }),
    );
    this.q('[data-act="prev"]').addEventListener('click', () => {
      this.stop();
      this.goTo(this.step - 1);
    });
    this.q('[data-act="next"]').addEventListener('click', () => {
      this.stop();
      this.goTo(this.step + 1);
    });
    this.q('[data-act="play"]').addEventListener('click', () => this.togglePlay());
    const scrub = this.q<HTMLInputElement>('.studio-scrub');
    scrub.addEventListener('input', () => {
      this.stop();
      this.frame = Number(scrub.value);
      this.render(false);
    });
    // Teclado: flechas para los pasos y espacio para reproducir, con el foco dentro del guion
    this.q('.studio-script').addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement;
      if (target.matches('input')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        this.stop();
        this.goTo(this.step + (e.key === 'ArrowRight' ? 1 : -1));
        this.q<HTMLButtonElement>(`[data-step="${this.step}"]`).focus();
      } else if (e.key === ' ' && !target.matches('button')) {
        e.preventDefault();
        this.togglePlay();
      }
    });
  }

  // ---------------------------------------------------------------- Posición

  private loadPreset(p: Preset, button?: HTMLElement) {
    const rules = this.rules;
    if (!rules) return;
    rules.load(p.fen ?? START_FEN);
    for (const m of p.moves?.split(' ') ?? []) rules.play(m);
    const index = this.script!.presets.indexOf(p);
    this.root.querySelectorAll<HTMLElement>('[data-preset]').forEach((b, i) => b.setAttribute('aria-pressed', String(button ? b === button : i === index)));
    this.positionChanged();
  }

  private onMove(uci: string) {
    if (!this.rules?.play(uci)) return;
    this.root.querySelectorAll<HTMLElement>('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    this.positionChanged();
  }

  private positionChanged() {
    const rules = this.rules!;
    const fen = rules.fen();
    const over = rules.status().result !== 'ongoing';
    this.board!.setPosition(fen, { animate: true });
    this.board!.setInteractive(over ? null : fen.split(' ')[1] === 'w' ? 'white' : 'black', rules.legalMoves());
    this.board!.setArrows([]);
    this.board!.setHeat([]);
    this.board!.setBadge(null);
    (this.q('[data-undo]') as HTMLButtonElement).disabled = rules.moveCount() === 0;
    this.stop();
    this.data = null;
    const token = ++this.token;
    if (over) {
      this.root.classList.add('over');
      this.say(t.explain.gameOver, 'sad');
      this.q('.studio-stage').innerHTML = '';
      return;
    }
    this.root.classList.remove('over');
    this.root.classList.add('loading');
    this.say(t.explain.thinking, 'think');
    this.script!.load(this.context())
      .then((data) => {
        if (token !== this.token || this.disposed) return;
        this.data = data;
        this.root.classList.remove('loading');
        this.goTo(this.step, true);
      })
      .catch(() => {
        // Cancelado al salir de la página
      });
  }

  private context(): StudioContext {
    return { fen: this.rules!.fen(), rules: this.rules!, client: this.client! };
  }

  // ---------------------------------------------------------------- Pasos y fotogramas

  private framesOf(step: number): number {
    const s = this.script!.steps[step];
    return s.frames ? Math.max(1, s.frames(this.data)) : 1;
  }

  /** Va a un paso. Los pasos animados empiezan por el principio y se reproducen solos (salvo movimiento reducido). */
  private goTo(step: number, keepFrame = false) {
    if (!this.script || this.data === null) return;
    const steps = this.script.steps.length;
    this.step = Math.max(0, Math.min(steps - 1, step));
    const frames = this.framesOf(this.step);
    const animate = frames > 1 && !reducedMotion() && !keepFrame;
    this.frame = animate ? 0 : frames - 1;
    this.render(true);
    if (animate && this.playing !== 'tour') this.play('frames');
  }

  private render(fresh: boolean) {
    const script = this.script!;
    const step = script.steps[this.step];
    const data = this.data;
    const ctx = this.context();
    const frames = this.framesOf(this.step);
    this.frame = Math.min(this.frame, frames - 1);

    this.root.querySelectorAll<HTMLElement>('[data-step]').forEach((b, i) => {
      b.setAttribute('aria-selected', String(i === this.step));
      b.classList.toggle('done', i < this.step);
      b.tabIndex = i === this.step ? 0 : -1;
    });
    const stage = this.q('.studio-stage');
    stage.setAttribute('aria-labelledby', `studio-step-${this.step}`);
    if (fresh) {
      stage.classList.remove('enter');
      void stage.offsetWidth;
      stage.classList.add('enter');
    }
    step.render(data, this.frame, stage, ctx);
    const said = step.narrate(data, this.frame);
    this.say(said.text, said.mood ?? 'idle');

    const view = step.board?.(data, this.frame, ctx) ?? {};
    this.board!.setArrows(view.arrows ?? []);
    this.board!.setHeat(view.heat ?? []);
    this.board!.setBadge(view.badge ?? null);

    const scrub = this.q<HTMLInputElement>('.studio-scrub');
    scrub.hidden = frames <= 1;
    scrub.max = String(frames - 1);
    scrub.value = String(this.frame);
    this.q('.studio-count').textContent = t.explain.stepOf(this.step + 1, script.steps.length);
    (this.q('[data-act="prev"]') as HTMLButtonElement).disabled = this.step === 0;
    (this.q('[data-act="next"]') as HTMLButtonElement).disabled = this.step === script.steps.length - 1;
  }

  private say(text: string, mood: Mood) {
    this.q('.studio-say').innerHTML = text;
    setMood(this.root.querySelector('.studio-mascot'), mood);
  }

  // ---------------------------------------------------------------- Reproducción

  private togglePlay() {
    if (this.playing) return this.stop();
    if (this.data === null) return;
    // Al final del recorrido, vuelve a empezar
    const last = this.script!.steps.length - 1;
    if (this.step === last && this.frame >= this.framesOf(last) - 1) {
      this.step = 0;
      this.frame = 0;
      this.render(true);
    }
    this.play('tour');
  }

  private play(mode: 'frames' | 'tour') {
    this.stop();
    this.playing = mode;
    const btn = this.q('[data-act="play"]');
    btn.textContent = '❚❚';
    btn.setAttribute('aria-label', t.explain.pause);
    const tick = () => {
      const frames = this.framesOf(this.step);
      if (this.frame < frames - 1) {
        this.frame++;
        this.render(false);
        this.timer = window.setTimeout(tick, FRAME_MS);
        return;
      }
      if (mode === 'frames' || this.step >= this.script!.steps.length - 1) return this.stop();
      this.step++;
      this.frame = reducedMotion() ? this.framesOf(this.step) - 1 : 0;
      this.render(true);
      this.timer = window.setTimeout(tick, this.framesOf(this.step) > 1 ? FRAME_MS : STEP_MS);
    };
    // En un paso estático el primer salto espera a que se lea
    this.timer = window.setTimeout(tick, this.framesOf(this.step) > 1 && this.frame < this.framesOf(this.step) - 1 ? FRAME_MS : STEP_MS);
  }

  private stop() {
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.playing = null;
    const btn = this.root.querySelector<HTMLElement>('[data-act="play"]');
    if (btn) {
      btn.textContent = '▶';
      btn.setAttribute('aria-label', t.explain.play);
    }
  }
}
