// Explicadores interactivos de las fichas de motor: muestran por dentro lo que hace cada familia de
// motores sobre una posición que se puede cambiar jugando en el tablero. Los datos salen del núcleo C++
// (engines/explain.cpp) a través del worker; aquí solo se dibujan.
import { Board } from '../board/board';
import { EngineClient } from '../engine/client';
import { START_FEN, type Rules } from '../engine/rules';

export type ExplainerKind = 'tree' | 'mcts' | 'nnue' | 'policy';

const KIND_BY_ENGINE: Record<string, ExplainerKind> = {
  minimax: 'tree',
  alphabeta: 'tree',
  mcts: 'mcts',
  nnue: 'nnue',
  policy: 'policy',
  alphazero: 'policy',
};

interface Copy {
  title: string;
  lead: string;
}

const COPY: Record<string, Copy> = {
  minimax: {
    title: 'Míralo buscar: minimax frente a alfa-beta',
    lead: 'Minimax mira todas las respuestas a todas las jugadas. Aquí recorre el árbol con poda alfa-beta, la mejora que usan todos los motores serios: las ramas que se apagan son las que minimax miraría y alfa-beta se ahorra sin cambiar el resultado.',
  },
  alphabeta: {
    title: 'La poda, paso a paso',
    lead: 'Cada nodo recibe una ventana (α, β): lo que la raíz ya tiene asegurado y lo máximo que el rival le dejará. Cuando una respuesta demuestra que una línea es peor que otra ya vista, sus hermanas se podan. Invierte el orden de las jugadas y verás cómo la poda casi desaparece: por eso los motores ordenan tan bien.',
  },
  mcts: {
    title: 'El árbol que crece por donde merece la pena',
    lead: 'Cada iteración baja por el árbol eligiendo con UCB (buen resultado + poco explorado), añade un nodo, simula dos jugadas al azar y sube el resultado. Con las iteraciones, las visitas se inclinan hacia las jugadas que mejor resultado dan, sin dejar de probar las demás de vez en cuando.',
  },
  nnue: {
    title: 'Lo que ve la red',
    lead: 'La NNUE no suma valores fijos de piezas: cada pieza vale según dónde está y qué la rodea. El tinte de cada casilla es cuánto cambia la evaluación si esa pieza desaparece; debajo, las 256 neuronas de cada perspectiva tras la activación.',
  },
  policy: {
    title: 'La intuición de la red',
    lead: 'La red mira la posición una sola vez, sin calcular nada, y reparte la probabilidad entre las jugadas legales. Intuición juega directamente la flecha más gruesa.',
  },
  alphazero: {
    title: 'La intuición que guía la búsqueda',
    lead: 'La misma ResNet da dos cosas: una política (qué jugadas merecen atención) y un valor (quién va mejor). AlphaZero-lite usa la política para decidir qué ramas explorar en su MCTS y el valor en lugar de simular partidas.',
  },
};

interface Preset {
  label: string;
  fen?: string;
  moves?: string;
}

const PRESETS: Preset[] = [
  { label: 'Inicio', fen: START_FEN },
  { label: 'Italiana', moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5' },
  { label: 'Mate de pasillo', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' },
  { label: 'Najdorf', moves: 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6' },
  { label: 'Regalo griego', fen: 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1' },
];

export function explainerFor(engineId: string): ExplainerKind | null {
  return KIND_BY_ENGINE[engineId] ?? null;
}

/** Marcador de la sección; `Explainer` la rellena cuando entra en pantalla. */
export function explainerSection(engineId: string): string {
  const copy = COPY[engineId];
  if (!copy) return '';
  return `<section class="container explainer" id="explainer" aria-labelledby="explainer-title">
      <header class="explainer-head">
        <span class="eyebrow">Míralo pensar</span>
        <h2 class="display" id="explainer-title">${copy.title}</h2>
        <p class="section-lead">${copy.lead}</p>
      </header>
      <div class="explainer-body" data-kind="${explainerFor(engineId)}"></div>
    </section>`;
}

// ------------------------------------------------------------------ Tipos de los datos del C++

interface TreeNode {
  id: number;
  parent: number;
  depth: number;
  san: string;
  alpha: number;
  beta: number;
  value: number;
  visit: number;
  pruned: boolean;
  leaf: boolean;
  best: boolean;
}

interface TreeData {
  depth: number;
  width: number;
  value: number;
  steps: number;
  minimaxNodes: number;
  alphaBetaNodes: number;
  otherOrderNodes: number;
  nodes: TreeNode[];
}

interface MctsChild {
  san: string;
  uci: string;
  visits: number;
  q: number;
  ucb: number | null;
  children?: MctsChild[];
}

interface MctsSnapshot {
  iteration: number;
  nodes: number;
  children: MctsChild[];
  last: { path: string[]; expanded: string; rollout: string[]; result: number };
}

interface MctsData {
  side: 'white' | 'black';
  snapshots: MctsSnapshot[];
}

interface NnueData {
  eval: number;
  pieces: { sq: number; delta: number }[];
  white: number[];
  black: number[];
}

interface PolicyData {
  legal: number;
  moves: { uci: string; san: string; p: number }[];
  value: number;
}

// ------------------------------------------------------------------ Utilidades

const MATE = 30000;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function pawns(cp: number, sign = false): string {
  if (Math.abs(cp) >= MATE - 100) return cp > 0 ? 'M' : '−M';
  if (Math.abs(cp) > MATE) return cp > 0 ? '+∞' : '−∞';
  const v = (cp / 100).toFixed(1).replace('-', '−');
  return sign && cp > 0 ? `+${v}` : v;
}

function bound(v: number): string {
  if (v <= -MATE) return '−∞';
  if (v >= MATE) return '+∞';
  return pawns(v);
}

const PIECE_NAMES: Record<string, string> = { p: 'Peón', n: 'Caballo', b: 'Alfil', r: 'Torre', q: 'Dama', k: 'Rey' };
const CLASSIC: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

function pieceAt(fen: string, sq: number): string {
  const rows = fen.split(' ')[0].split('/');
  const row = rows[7 - (sq >> 3)];
  let file = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) file += Number(ch);
    else {
      if (file === (sq & 7)) return ch;
      file++;
    }
  }
  return '';
}

const squareName = (sq: number) => 'abcdefgh'[sq & 7] + ((sq >> 3) + 1);

// ------------------------------------------------------------------ Explicador

export class Explainer {
  private readonly body: HTMLElement;
  private readonly kind: ExplainerKind;
  private client: EngineClient | null = null;
  private rules: Rules | null = null;
  private board: Board | null = null;
  private observer: IntersectionObserver | null = null;
  private timer = 0;
  private token = 0;
  private disposed = false;

  // Árbol
  private tree: TreeData | null = null;
  private events: { kind: 'visit' | 'prune'; nodes: number[] }[] = [];
  private doneAt: number[] = [];
  private step = -1;
  private depth = 3;
  private goodOrder = true;

  // MCTS
  private mcts: MctsData | null = null;
  private snap = 0;

  constructor(
    section: HTMLElement,
    engineId: string,
    private readonly makeRules: () => Promise<Rules>,
  ) {
    this.body = section.querySelector<HTMLElement>('.explainer-body')!;
    this.kind = explainerFor(engineId)!;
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
    window.clearInterval(this.timer);
    this.client?.dispose();
    this.client = null;
  }

  private async start() {
    this.body.innerHTML = this.layout();
    this.board = new Board(this.q('.explainer-board'), { onMove: (uci) => this.onMove(uci) });
    this.bindCommon();
    this.rules = await this.makeRules();
    if (this.disposed) return;
    this.client = new EngineClient();
    this.loadPreset(PRESETS[1]);
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.body.querySelector<T>(sel)!;
  }

  // ---------------------------------------------------------------- Maquetación

  private layout(): string {
    const presets = PRESETS.map(
      (p, i) => `<button type="button" class="btn small" data-preset="${i}">${p.label}</button>`,
    ).join('');
    return `
      <div class="explainer-stage">
        <div class="explainer-position">
          <div class="board-frame"><div class="explainer-board"></div></div>
          <div class="explainer-presets" role="group" aria-label="Posiciones de ejemplo">${presets}
            <button type="button" class="btn small ghost" data-undo>↶ Deshacer</button>
          </div>
          <p class="explainer-hint">Haz una jugada en el tablero para analizar otra posición.</p>
        </div>
        <div class="explainer-view panel">${this.viewLayout()}</div>
      </div>`;
  }

  private viewLayout(): string {
    switch (this.kind) {
      case 'tree':
        return `
          <div class="xp-toolbar">
            <div class="segmented" role="radiogroup" aria-label="Profundidad">
              ${[2, 3].map((d) => `<button type="button" class="seg${d === this.depth ? ' active' : ''}" role="radio" aria-checked="${d === this.depth}" data-depth="${d}">${d} plies</button>`).join('')}
            </div>
            <div class="segmented" role="radiogroup" aria-label="Orden de las jugadas">
              <button type="button" class="seg active" role="radio" aria-checked="true" data-order="good">Mejores primero</button>
              <button type="button" class="seg" role="radio" aria-checked="false" data-order="bad">Peores primero</button>
            </div>
          </div>
          <div class="xp-tree-scroll"><svg class="xp-tree" role="img" aria-label="Árbol de búsqueda"></svg></div>
          <div class="xp-player">
            <button type="button" class="btn icon" data-act="reset" aria-label="Al principio">⏮</button>
            <button type="button" class="btn icon" data-act="back" aria-label="Paso atrás">◀</button>
            <button type="button" class="btn icon" data-act="play" aria-label="Reproducir">▶</button>
            <button type="button" class="btn icon" data-act="next" aria-label="Paso adelante">▶|</button>
            <button type="button" class="btn icon" data-act="end" aria-label="Al final">⏭</button>
            <p class="xp-event" aria-live="polite"></p>
          </div>
          <div class="xp-counters"></div>
          <p class="xp-legend"><span class="lg-max"></span> te toca a ti (maximiza) · <span class="lg-min"></span> le toca al rival (minimiza) ·
            <span class="lg-pruned"></span> podado · valores en peones desde el bando que mueve.</p>
          <p class="xp-note">Árbol didáctico: en cada nodo solo las 3 jugadas que mejor pinta tienen a simple vista y evaluación estática en las hojas. El motor real ordena mejor y mira mucho más hondo.</p>`;
      case 'mcts':
        return `
          <div class="xp-toolbar">
            <span class="xp-iter" aria-live="polite"></span>
            <input type="range" class="xp-slider" min="0" max="0" value="0" aria-label="Iteración" />
            <button type="button" class="btn icon" data-act="play" aria-label="Reproducir">▶</button>
          </div>
          <svg class="xp-mcts" role="img" aria-label="Árbol de MCTS"></svg>
          <ol class="xp-phases"></ol>
          <p class="xp-note">Grosor = visitas. Entre paréntesis, la probabilidad media de ganar para quien juega esa jugada. Simulaciones de dos jugadas como las del motor MCTS.</p>`;
      case 'nnue':
        return `
          <div class="xp-eval"></div>
          <ol class="xp-pieces"></ol>
          <div class="xp-neurons">
            <figure><figcaption>Acumulador de las blancas</figcaption><div class="xp-grid" data-side="white"></div></figure>
            <figure><figcaption>Acumulador de las negras</figcaption><div class="xp-grid" data-side="black"></div></figure>
          </div>
          <p class="xp-note">Aportación = evaluación con la pieza menos evaluación sin ella, en peones, a favor del bando de la pieza. Por eso no suman la evaluación: la red no es una suma de piezas. Los reyes no se pueden quitar.</p>`;
      case 'policy':
        return `
          <div class="xp-value"></div>
          <ol class="xp-policy"></ol>
          <p class="xp-note">Probabilidades de la política (softmax sobre las jugadas legales). Valor de la cabeza de valor convertido en probabilidad de ganar para las blancas.</p>`;
    }
  }

  private bindCommon() {
    this.body.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) =>
      b.addEventListener('click', () => this.loadPreset(PRESETS[Number(b.dataset.preset)])),
    );
    this.q('[data-undo]').addEventListener('click', () => {
      if (this.rules?.undo()) this.positionChanged();
    });
    if (this.kind === 'tree') {
      this.body.querySelectorAll<HTMLButtonElement>('[data-depth]').forEach((b) =>
        b.addEventListener('click', () => {
          this.depth = Number(b.dataset.depth);
          this.setSegment('[data-depth]', b);
          void this.refresh();
        }),
      );
      this.body.querySelectorAll<HTMLButtonElement>('[data-order]').forEach((b) =>
        b.addEventListener('click', () => {
          this.goodOrder = b.dataset.order === 'good';
          this.setSegment('[data-order]', b);
          void this.refresh();
        }),
      );
      this.body.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) =>
        b.addEventListener('click', () => this.treeAction(b.dataset.act!)),
      );
    }
    if (this.kind === 'mcts') {
      const slider = this.q<HTMLInputElement>('.xp-slider');
      slider.addEventListener('input', () => {
        this.stopPlaying();
        this.snap = Number(slider.value);
        this.renderMcts();
      });
      this.q('[data-act="play"]').addEventListener('click', () => this.toggleMctsPlay());
    }
  }

  private setSegment(sel: string, active: HTMLElement) {
    this.body.querySelectorAll<HTMLElement>(sel).forEach((b) => {
      b.classList.toggle('active', b === active);
      b.setAttribute('aria-checked', String(b === active));
    });
  }

  // ---------------------------------------------------------------- Posición

  private loadPreset(p: Preset) {
    const rules = this.rules;
    if (!rules) return;
    rules.load(p.fen ?? START_FEN);
    for (const m of p.moves?.split(' ') ?? []) rules.play(m);
    this.positionChanged();
  }

  private onMove(uci: string) {
    if (!this.rules?.play(uci)) return;
    this.positionChanged();
  }

  private positionChanged() {
    const rules = this.rules!;
    const fen = rules.fen();
    const over = rules.status().result !== 'ongoing';
    this.board!.setPosition(fen, { animate: true });
    const turn = fen.split(' ')[1] === 'w' ? 'white' : 'black';
    this.board!.setInteractive(over ? null : turn, rules.legalMoves());
    this.board!.setArrows([]);
    this.board!.setHeat([]);
    (this.q('[data-undo]') as HTMLButtonElement).disabled = rules.moveCount() === 0;
    if (over) {
      this.q('.explainer-view').classList.add('over');
      return;
    }
    this.q('.explainer-view').classList.remove('over');
    void this.refresh();
  }

  private async refresh() {
    const client = this.client;
    const rules = this.rules;
    if (!client || !rules) return;
    const fen = rules.fen();
    const token = ++this.token;
    this.stopPlaying();
    try {
      switch (this.kind) {
        case 'tree': {
          const data = await client.explain<TreeData>(this.goodOrder ? 'alphabeta' : 'alphabeta-bad', fen, this.depth, 3);
          if (token !== this.token) return;
          this.setTree(data);
          break;
        }
        case 'mcts': {
          const data = await client.explain<MctsData>('mcts', fen, 2000);
          if (token !== this.token) return;
          this.mcts = data;
          const slider = this.q<HTMLInputElement>('.xp-slider');
          slider.max = String(data.snapshots.length - 1);
          this.snap = reducedMotion() ? data.snapshots.length - 1 : 0;
          slider.value = String(this.snap);
          this.renderMcts();
          if (!reducedMotion()) this.toggleMctsPlay();
          break;
        }
        case 'nnue': {
          const data = await client.explain<NnueData>('nnue', fen);
          if (token !== this.token) return;
          this.renderNnue(data, fen);
          break;
        }
        case 'policy': {
          const data = await client.explain<PolicyData>('policy', fen, 8);
          if (token !== this.token) return;
          this.renderPolicy(data);
          break;
        }
      }
    } catch {
      // Cancelado al salir de la página
    }
  }

  private stopPlaying() {
    window.clearInterval(this.timer);
    this.timer = 0;
    this.body.querySelectorAll<HTMLElement>('[data-act="play"]').forEach((b) => {
      b.textContent = '▶';
      b.setAttribute('aria-label', 'Reproducir');
    });
  }

  private startPlaying(tick: () => boolean, ms: number) {
    this.stopPlaying();
    const btn = this.q('[data-act="play"]');
    btn.textContent = '❚❚';
    btn.setAttribute('aria-label', 'Pausa');
    this.timer = window.setInterval(() => {
      if (!tick()) this.stopPlaying();
    }, ms);
  }

  // ---------------------------------------------------------------- Alfa-beta

  private setTree(data: TreeData) {
    this.tree = data;
    // Línea de tiempo: en cada paso se visita un nodo o se podan los hermanos restantes
    this.events = Array.from({ length: data.steps }, () => ({ kind: 'visit' as 'visit' | 'prune', nodes: [] as number[] }));
    for (const n of data.nodes) {
      if (n.visit < 0) continue;
      const ev = this.events[n.visit];
      if (n.pruned) ev.kind = 'prune';
      ev.nodes.push(n.id);
    }
    // Paso en que se conoce el valor de cada nodo: el último paso de su subárbol
    this.doneAt = data.nodes.map((n) => n.visit);
    for (let i = data.nodes.length - 1; i > 0; i--) {
      const p = data.nodes[i].parent;
      this.doneAt[p] = Math.max(this.doneAt[p], this.doneAt[i]);
    }
    this.step = reducedMotion() ? data.steps - 1 : 0;
    this.renderTree();
    if (!reducedMotion()) this.treeAction('play');
  }

  private treeAction(act: string) {
    const t = this.tree;
    if (!t) return;
    const last = t.steps - 1;
    if (act === 'play') {
      if (this.timer) return this.stopPlaying();
      if (this.step >= last) this.step = 0;
      this.startPlaying(() => {
        this.step = Math.min(last, this.step + 1);
        this.renderTree();
        return this.step < last;
      }, 650);
      return;
    }
    this.stopPlaying();
    if (act === 'reset') this.step = 0;
    if (act === 'back') this.step = Math.max(0, this.step - 1);
    if (act === 'next') this.step = Math.min(last, this.step + 1);
    if (act === 'end') this.step = last;
    this.renderTree();
  }

  private renderTree() {
    const t = this.tree!;
    const nodes = t.nodes;
    const children: number[][] = nodes.map(() => []);
    for (const n of nodes) if (n.parent >= 0) children[n.parent].push(n.id);

    // Hojas repartidas a lo ancho por orden de recorrido; cada padre en el centro de sus hijos
    const x: number[] = new Array(nodes.length).fill(0);
    let leafX = 0;
    const place = (id: number) => {
      if (!children[id].length) {
        x[id] = leafX++;
        return;
      }
      children[id].forEach(place);
      x[id] = (x[children[id][0]] + x[children[id].at(-1)!]) / 2;
    };
    place(0);
    const gap = 34;
    const rowH = 92;
    const width = Math.max(leafX, 4) * gap;
    const height = t.depth * rowH + 64;
    const X = (id: number) => gap / 2 + x[id] * gap + (width - leafX * gap) / 2;
    const Y = (id: number) => 26 + nodes[id].depth * rowH;

    const s = this.step;
    const ev = this.events[s];
    const finished = s >= t.steps - 1;
    // Variante principal (al terminar): seguir el mejor hijo desde la raíz
    const pv = new Set<number>();
    if (finished) {
      let cur = 0;
      pv.add(0);
      for (;;) {
        const next = children[cur].find((c) => nodes[c].best);
        if (next === undefined) break;
        pv.add(next);
        cur = next;
      }
    }
    const current = ev?.kind === 'visit' ? ev.nodes[0] : -1;
    // Ruta del nodo actual hasta la raíz
    const path = new Set<number>();
    for (let c = current; c >= 0; c = nodes[c].parent) path.add(c);

    let edges = '';
    let dots = '';
    for (const n of nodes) {
      const seen = n.visit >= 0 && n.visit <= s;
      const cls = [
        n.pruned ? 'pruned' : '',
        seen ? 'seen' : 'unseen',
        pv.has(n.id) ? 'pv' : '',
        path.has(n.id) ? 'path' : '',
        n.id === current ? 'current' : '',
        ev?.kind === 'prune' && ev.nodes.includes(n.id) ? 'cut' : '',
        n.depth % 2 === 0 ? 'max' : 'min',
      ]
        .filter(Boolean)
        .join(' ');
      if (n.parent >= 0) {
        edges += `<line class="xp-edge ${cls}" x1="${X(n.parent)}" y1="${Y(n.parent)}" x2="${X(n.id)}" y2="${Y(n.id)}" />`;
        edges += `<text class="xp-san ${cls}" x="${X(n.id)}" y="${Y(n.id) - 15}">${n.san}</text>`;
      }
      const r = n.id === 0 ? 11 : 8.5;
      const shape =
        n.depth % 2 === 0
          ? `<rect class="xp-node ${cls}" x="${X(n.id) - r}" y="${Y(n.id) - r}" width="${2 * r}" height="${2 * r}" rx="3" />`
          : `<circle class="xp-node ${cls}" cx="${X(n.id)}" cy="${Y(n.id)}" r="${r}" />`;
      dots += shape;
      if (n.pruned && seen) dots += `<text class="xp-cut" x="${X(n.id)}" y="${Y(n.id) + 4}">✂</text>`;
      else if (seen && this.doneAt[n.id] <= s) dots += `<text class="xp-val ${cls}" x="${X(n.id)}" y="${Y(n.id) + 24}">${pawns(n.value)}</text>`;
    }
    const svg = this.q<SVGSVGElement & HTMLElement>('.xp-tree');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.minWidth = `${Math.min(width, 640)}px`;
    svg.innerHTML = `<g>${edges}</g><g>${dots}</g>`;
    // En pantallas estrechas el árbol se desplaza: mantener a la vista el nodo que se está mirando
    const scroller = this.q('.xp-tree-scroll');
    if (scroller.scrollWidth > scroller.clientWidth + 1) {
      const focus = current >= 0 ? current : finished ? [...pv].at(-1)! : 0;
      const target = (X(focus) / width) * scroller.scrollWidth - scroller.clientWidth / 2;
      scroller.scrollTo({ left: target, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }

    // Texto del paso actual
    let text = '';
    if (s === 0) text = `Empieza en la raíz con la ventana (α, β) = (−∞, +∞).`;
    else if (ev?.kind === 'prune') {
      const parent = nodes[nodes[ev.nodes[0]].parent];
      const names = ev.nodes.map((id) => nodes[id].san).join(', ');
      text =
        parent.depth % 2 === 0
          ? `Poda: ya hay una jugada que garantiza más de lo que el rival permitiría (α ≥ β). ${names} no se miran.`
          : `Poda: esta respuesta ya deja la línea peor que otra alternativa de la raíz (α ≥ β). ${names} no se miran.`;
    } else if (current >= 0) {
      const n = nodes[current];
      const line = [...path].reverse().slice(1).map((id) => nodes[id].san).join(' ');
      text = n.leaf
        ? `${line}: hoja, evaluación estática ${pawns(n.value, true)}.`
        : `${line}: entra con la ventana (${bound(n.alpha)}, ${bound(n.beta)}).`;
    }
    if (finished) {
      const line = [...pv].slice(1).map((id) => nodes[id].san).join(' ');
      text = `Terminado. Valor de la raíz ${pawns(t.value, true)}; variante principal: ${line}.`;
    }
    this.q('.xp-event').textContent = text;

    const visited = nodes.filter((n) => !n.pruned && n.visit >= 0 && n.visit <= s).length;
    const saved = Math.round((1 - t.alphaBetaNodes / t.minimaxNodes) * 100);
    this.q('.xp-counters').innerHTML = `
      <div><span>Visitados</span><b>${visited}<small> / ${t.alphaBetaNodes}</small></b></div>
      <div><span>Minimax sin poda</span><b>${t.minimaxNodes}</b></div>
      <div><span>Ahorro de la poda</span><b>${saved}%</b></div>
      <div><span>${this.goodOrder ? 'Con el peor orden' : 'Con el mejor orden'}</span><b>${t.otherOrderNodes}</b></div>`;

    // En el tablero: la primera jugada de la línea que se está mirando, o la mejor al terminar
    const rootMove = (id: number) => {
      let c = id;
      while (c > 0 && nodes[c].parent !== 0) c = nodes[c].parent;
      return c > 0 ? nodes[c].san : '';
    };
    const san = finished ? rootMove([...pv][1] ?? -1) : current > 0 ? rootMove(current) : '';
    const move = san ? this.rules!.legalMoves().find((m) => m.san === san) : undefined;
    this.board!.setArrows(move ? [{ uci: move.uci, kind: finished ? 'best' : 'pv' }] : []);
  }

  // ---------------------------------------------------------------- MCTS

  private toggleMctsPlay() {
    if (this.timer) return this.stopPlaying();
    const data = this.mcts;
    if (!data) return;
    if (this.snap >= data.snapshots.length - 1) this.snap = 0;
    this.renderMcts();
    this.startPlaying(() => {
      this.snap = Math.min(data.snapshots.length - 1, this.snap + 1);
      this.q<HTMLInputElement>('.xp-slider').value = String(this.snap);
      this.renderMcts();
      return this.snap < data.snapshots.length - 1;
    }, 1100);
  }

  private renderMcts() {
    const data = this.mcts!;
    const snap = data.snapshots[this.snap];
    const total = Math.max(1, snap.iteration);
    const svg = this.q<SVGSVGElement & HTMLElement>('.xp-mcts');
    const narrow = svg.clientWidth > 0 && svg.clientWidth < 520;
    const kids = snap.children.filter((c) => c.visits > 0).slice(0, narrow ? 4 : 8);
    this.q('.xp-iter').innerHTML = `<b>${snap.iteration.toLocaleString('es')}</b> ${snap.iteration === 1 ? 'iteración' : 'iteraciones'} · ${snap.nodes.toLocaleString('es')} nodos`;

    const W = narrow ? 380 : 640;
    const H = 290;
    const rootX = W / 2;
    const colW = W / Math.max(kids.length, 1);
    const thick = (v: number) => 1 + 14 * Math.sqrt(v / total);
    let g = '';
    const pathSet = snap.last.path;
    kids.forEach((c, i) => {
      const cx = colW * (i + 0.5);
      const cy = 130;
      const onPath = pathSet[0] === c.san;
      g += `<path class="xp-branch${onPath ? ' path' : ''}" d="M${rootX},34 C${rootX},84 ${cx},74 ${cx},${cy}" stroke-width="${thick(c.visits)}" />`;
      const grand = (c.children ?? []).slice(0, 3);
      grand.forEach((gc, j) => {
        const gx = cx + (j - (grand.length - 1) / 2) * Math.min(26, colW / 3.2);
        const gy = 236;
        const gPath = onPath && pathSet[1] === gc.san;
        g += `<path class="xp-branch sub${gPath ? ' path' : ''}" d="M${cx},${cy} L${gx},${gy}" stroke-width="${thick(gc.visits)}" />`;
        g += `<circle class="xp-mnode sub" cx="${gx}" cy="${gy}" r="${3 + 6 * Math.sqrt(gc.visits / total)}" />`;
        // Rótulos escalonados para que no se pisen los de nietos vecinos
        g += `<text class="xp-mlabel sub" x="${gx}" y="${gy + (j % 2 ? 36 : 22)}">${gc.san}</text>`;
      });
      g += `<circle class="xp-mnode${onPath ? ' path' : ''}" cx="${cx}" cy="${cy}" r="${4 + 10 * Math.sqrt(c.visits / total)}" />`;
      g += `<text class="xp-mlabel" x="${cx}" y="${cy - 22}">${c.san}</text>`;
      g += `<text class="xp-mstat" x="${cx}" y="${cy + 32}">${c.visits} (${Math.round(c.q * 100)}%)</text>`;
    });
    g += `<circle class="xp-mnode root" cx="${rootX}" cy="28" r="10" />`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = g;

    const last = snap.last;
    const result = Math.round(last.result * 100);
    this.q('.xp-phases').innerHTML = `
      <li><b>1 · Selección</b><span>${last.path.length ? last.path.join(' → ') : 'raíz (aún no hay hijos)'}</span></li>
      <li><b>2 · Expansión</b><span>${last.expanded ? `añade ${last.expanded}` : 'posición terminal'}</span></li>
      <li><b>3 · Simulación</b><span>${last.rollout.length ? last.rollout.join(' ') : '—'} → ${result}% para quien movió</span></li>
      <li><b>4 · Retropropagación</b><span>suma el resultado en toda la ruta, alternando el punto de vista</span></li>`;

    const maxV = kids[0]?.visits ?? 1;
    this.board!.setArrows(kids.slice(0, 4).map((c) => ({ uci: c.uci, kind: 'policy' as const, weight: c.visits / maxV })));
  }

  // ---------------------------------------------------------------- NNUE

  private renderNnue(data: NnueData, fen: string) {
    const own = data.pieces.map((p) => {
      const piece = pieceAt(fen, p.sq);
      const white = piece === piece.toUpperCase();
      return { ...p, piece: piece.toLowerCase(), white, value: white ? p.delta : -p.delta };
    });
    const max = Math.max(100, ...own.map((p) => Math.abs(p.value)));
    this.board!.setHeat(own.map((p) => ({ sq: p.sq, value: p.value / max, label: (p.value / 100).toFixed(1) })));

    const e = data.eval;
    const side = Math.abs(e) < 30 ? 'igualada' : e > 0 ? 'mejor para las blancas' : 'mejor para las negras';
    this.q('.xp-eval').innerHTML = `<span>Evaluación de la red</span><b>${pawns(e, true)}</b><small>${side}</small>`;

    const sorted = [...own].sort((a, b) => b.value - a.value);
    const rows = sorted.slice(0, 5);
    const worst = sorted.at(-1);
    if (worst && !rows.includes(worst)) rows.push(worst);
    this.q('.xp-pieces').innerHTML = rows
      .map((p) => {
        const classic = CLASSIC[p.piece];
        return `<li><span class="xp-piece ${p.white ? 'w' : 'b'}">${PIECE_NAMES[p.piece]} ${squareName(p.sq)}</span>
          <b>${(p.value / 100).toFixed(1)}</b><small>clásico ${classic}</small></li>`;
      })
      .join('');

    for (const side of ['white', 'black'] as const) {
      const grid = this.q(`.xp-grid[data-side="${side}"]`);
      grid.innerHTML = data[side].map((a) => `<i style="--a:${a}"></i>`).join('');
    }
  }

  // ---------------------------------------------------------------- Política

  private renderPolicy(data: PolicyData) {
    const maxP = data.moves[0]?.p ?? 1;
    this.board!.setArrows(data.moves.slice(0, 5).map((m) => ({ uci: m.uci, kind: 'policy' as const, weight: m.p / maxP })));
    const win = Math.round(((data.value + 1) / 2) * 100);
    this.q('.xp-value').innerHTML = `<span>Valor</span><div class="xp-meter" style="--w:${win}%"><i></i></div>
      <small>${win}% de ganar para las blancas · ${data.legal} jugadas legales</small>`;
    this.q('.xp-policy').innerHTML = data.moves
      .map(
        (m) => `<li><b>${m.san}</b><span class="xp-bar" style="--p:${(m.p / maxP) * 100}%"></span><small>${(m.p * 100).toFixed(1)}%</small></li>`,
      )
      .join('');
  }
}
