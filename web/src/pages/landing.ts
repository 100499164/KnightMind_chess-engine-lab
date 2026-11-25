// Página de inicio: presentación del proyecto con un tablero en directo donde dos motores juegan.
import { Board } from '../board/board';
import { ENGINE_CONTENT } from '../data/engines';
import { countWord } from './engines';
import { CancelledError, EngineClient } from '../engine/client';
import { metaFor } from '../engine/meta';
import { Rules, START_FEN } from '../engine/rules';
import { formatEval } from '../ui/analysis';

// Parejas y aperturas del tablero en directo: variadas y entre motores que dan partidas vistosas
const MATCHUPS: [string, string][] = [
  ['nnue', 'alphazero'],
  ['alphabeta', 'mcts'],
  ['alphazero', 'alphabeta'],
  ['nnue', 'alphabeta'],
  ['mcts', 'alphazero'],
  ['evolved', 'alphabeta'],
  ['policy', 'mcts'],
  ['pns', 'evolved'],
];
const OPENINGS = [
  'e2e4 e7e5 g1f3 b8c6',
  'd2d4 d7d5 c2c4 e7e6',
  'e2e4 c7c5 g1f3 d7d6',
  'd2d4 g8f6 c2c4 g7g6',
  'e2e4 e7e6 d2d4 d7d5',
  'c2c4 e7e5 b1c3 g8f6',
];
const MOVETIME_MS = 700;
const MAX_PLIES = 140;

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const name = (id: string) => ENGINE_CONTENT.find((e) => e.id === id)?.name ?? id;
const N = ENGINE_CONTENT.length;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export class LandingPage {
  private board: Board | null = null;
  private client: EngineClient | null = null;
  private rules: Rules | null = null;
  private running = 0; // token del bucle en directo
  private game = Math.floor(Math.random() * MATCHUPS.length);

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = this.template();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopLive();
      else if (!this.root.hidden) void this.startLive();
    });
  }

  enter() {
    window.scrollTo({ top: 0 });
    void this.startLive();
  }

  leave() {
    this.stopLive();
  }

  // ------------------------------------------------------------------ Tablero en directo

  private async startLive() {
    if (this.running) return;
    const token = ++this.running;
    this.board ??= new Board(this.root.querySelector('#live-board')!, { onMove: () => {} });
    this.rules ??= await Rules.create();
    this.client ??= new EngineClient();
    while (this.running === token) {
      await this.playOneGame(token);
      if (this.running !== token) return;
      await delay(3500);
      this.game++;
    }
  }

  private stopLive() {
    this.running = 0;
    this.client?.dispose();
    this.client = null;
  }

  private async playOneGame(token: number) {
    const rules = this.rules!;
    const [white, black] = MATCHUPS[this.game % MATCHUPS.length];
    const opening = OPENINGS[this.game % OPENINGS.length].split(' ');
    rules.load(START_FEN);
    const startFen = rules.fen();
    const played: string[] = [];
    const sans: string[] = [];
    for (const uci of opening) {
      sans.push(rules.play(uci) ?? '');
      played.push(uci);
    }
    this.board!.setPosition(rules.fen(), { animate: false });
    this.setCaption(white, black, sans, null);

    while (this.running === token && played.length < MAX_PLIES) {
      const status = rules.status();
      if (status.result !== 'ongoing') {
        const text = status.result === 'draw' ? 'Tablas' : status.result === 'white' ? `Gana ${name(white)}` : `Gana ${name(black)}`;
        this.setResult(text);
        return;
      }
      const engine = status.turn === 'white' ? white : black;
      let score: string | null = null;
      try {
        const res = await this.client!.search({
          startFen,
          moves: played,
          engine,
          movetimeMs: MOVETIME_MS,
          onInfo: (info) => {
            const sign = status.turn === 'white' ? 1 : -1;
            score = formatEval({ cp: info.score * sign, mate: info.mate === null ? null : info.mate * sign });
          },
        });
        if (this.running !== token) return;
        const legal = rules.legalMoves().find((m) => m.uci === res.best);
        const san = rules.play(res.best);
        if (!legal || san === null) return;
        played.push(res.best);
        sans.push(san);
        const st = rules.status();
        this.board!.setPosition(rules.fen(), {
          lastMove: [legal.from, legal.to],
          check: st.inCheck ? rules.kingSquare() : null,
        });
        this.setCaption(white, black, sans, score);
      } catch (e) {
        if (!(e instanceof CancelledError)) console.error(e);
        return;
      }
    }
    this.setResult('Tablas por longitud');
  }

  private setCaption(white: string, black: string, sans: string[], score: string | null) {
    const el = this.root.querySelector('#live-caption')!;
    const dot = (id: string) => `<i style="background:${metaFor(id).accent}"></i>`;
    el.innerHTML = `
      <span class="live-dot"></span>
      <span class="live-players">${dot(white)}${name(white)} <em>contra</em> ${dot(black)}${name(black)}</span>
      <span class="live-score num">${score ?? ''}</span>`;
    const moves = this.root.querySelector('#live-moves')!;
    const last = sans.slice(-8);
    const offset = sans.length - last.length;
    moves.innerHTML = last
      .map((s, i) => {
        const ply = offset + i;
        return `${ply % 2 === 0 ? `<b>${ply / 2 + 1}.</b>` : ''}<span>${s}</span>`;
      })
      .join(' ');
  }

  private setResult(text: string) {
    this.root.querySelector('#live-moves')!.insertAdjacentHTML('beforeend', ` <span class="live-result">${text}</span>`);
  }

  // ------------------------------------------------------------------ Plantilla

  private template(): string {
    const engines = ENGINE_CONTENT.map((e, i) => {
      const m = metaFor(e.id);
      return `
        <a class="index-row" href="#/motores/${e.id}" style="--engine-accent:${m.accent}">
          <span class="index-num num">${String(i + 1).padStart(2, '0')}</span>
          <span class="index-name serif">${e.name}</span>
          <span class="index-family">${m.family}</span>
          <span class="index-tagline">${e.tagline}</span>
          <span class="index-arrow" aria-hidden="true">→</span>
        </a>`;
    }).join('');

    return `
      <section class="hero container">
        <div class="hero-copy">
          <span class="eyebrow">${cap(countWord(N))} motores · C++ · WebAssembly</span>
          <h1 class="hero-title serif">${cap(countWord(N))} formas de <em>pensar</em> el ajedrez.</h1>
          <p class="hero-lead">
            Desde una jugada al azar hasta redes neuronales entrenadas jugando contra sí mismas. Todos los
            motores están escritos desde cero en C++, compilados a WebAssembly y se ejecutan en tu navegador.
            Juega contra ellos, ponlos a competir y mira lo que piensan en tiempo real.
          </p>
          <div class="hero-actions">
            <a class="btn primary large" href="#/jugar">Jugar ahora <span class="arrow-right">→</span></a>
            <a class="btn large" href="#/motores">Conoce los motores</a>
          </div>
          <dl class="hero-facts">
            <div><dt class="num">${N}</dt><dd>motores propios, del azar a redes neuronales</dd></div>
            <div><dt class="num">2 M</dt><dd>nodos por segundo en tu navegador</dd></div>
            <div><dt class="num">25,5 M</dt><dd>posiciones de autojuego para entrenar</dd></div>
            <div><dt class="num">0</dt><dd>servidores: todo corre en local</dd></div>
          </dl>
        </div>
        <figure class="hero-board">
          <div class="board-frame live-frame"><div id="live-board"></div></div>
          <figcaption>
            <div id="live-caption" class="live-caption"></div>
            <div id="live-moves" class="live-moves num"></div>
          </figcaption>
        </figure>
      </section>

      <section class="section container" id="motores">
        <header class="section-head">
          <span class="eyebrow">Los motores</span>
          <h2 class="section-title serif">De lanzar una moneda a una <em>red neuronal</em>.</h2>
          <p class="section-lead">
            Cada motor representa una idea distinta de la inteligencia artificial aplicada a los juegos.
            Están ordenados de más débil a más fuerte: cada uno gana con claridad al anterior.
          </p>
        </header>
        <nav class="engine-index">${engines}</nav>
      </section>

      <section class="section container">
        <header class="section-head">
          <span class="eyebrow">Cómo está hecho</span>
          <h2 class="section-title serif">Sin librerías de ajedrez. Sin <em>servidores</em>.</h2>
        </header>
        <div class="method">
          <article>
            <span class="method-num num">I</span>
            <h3 class="serif">Reglas en C++</h3>
            <p>Bitboards de 64 bits y <i>magic bitboards</i> para los ataques de las piezas deslizantes. El generador
              de jugadas legales se valida con <i>perft</i>: 119 060 324 posiciones a profundidad 6 desde la
              inicial, exactamente las que tiene que haber.</p>
          </article>
          <article>
            <span class="method-num num">II</span>
            <h3 class="serif">Del C++ al navegador</h3>
            <p>Emscripten compila el núcleo y los motores a WebAssembly con SIMD de 128 bits. La interfaz usa
              las reglas en el hilo principal y los motores piensan en un Web Worker, así la página nunca se congela.</p>
          </article>
          <article>
            <span class="method-num num">III</span>
            <h3 class="serif">Redes entrenadas en casa</h3>
            <p>Los motores juegan millones de posiciones contra sí mismos, PyTorch entrena las redes en una GPU y
              los pesos se cuantizan y se incrustan en el binario. La inferencia es código C++ propio.</p>
          </article>
        </div>
        ${architectureSvg()}
      </section>

      <section class="section container">
        <header class="section-head">
          <span class="eyebrow">Resultados</span>
          <h2 class="section-title serif">Medido, no <em>supuesto</em>.</h2>
          <p class="section-lead">Partidas desde aperturas aleatorias, jugando cada apertura con ambos colores.</p>
        </header>
        <div class="results">
          ${resultRow('nnue', 'alphabeta', '+75 =15 −30', 68.8, '120 partidas · ≈ +137 Elo')}
          ${resultRow('alphabeta', 'alphazero', '+20 =0 −0', 100, '20 partidas')}
          ${resultRow('alphazero', 'mcts', '+14 =1 −5', 72.5, '20 partidas')}
          ${resultRow('mcts', 'minimax', '+20 =0 −0', 100, '20 partidas')}
          ${resultRow('minimax', 'greedy', '+20 =0 −0', 100, '20 partidas')}
          ${resultRow('greedy', 'random', '+20 =0 −0', 100, '20 partidas')}
        </div>
      </section>

      <section class="closing container">
        <h2 class="serif">¿Quién gana? <em>Compruébalo tú.</em></h2>
        <div class="hero-actions">
          <a class="btn primary large" href="#/jugar">Jugar contra un motor <span class="arrow-right">→</span></a>
          <a class="btn large" href="#/jugar?modo=eve">Enfrentar dos motores</a>
          <a class="btn large ghost" href="#/jugar?modo=ciegas">Jugar a ciegas</a>
        </div>
      </section>

      <footer class="site-footer container">
        <span>Laboratorio de motores — un proyecto de ajedrez e inteligencia artificial en C++, WebAssembly y PyTorch.</span>
        <span>Piezas «cburnett» de Colin M. L. Burnett (GPLv2+ / CC BY-SA 3.0).</span>
      </footer>`;
  }
}

function resultRow(a: string, b: string, score: string, pct: number, note: string): string {
  return `
    <div class="result-row" style="--a:${metaFor(a).accent};--b:${metaFor(b).accent}">
      <span class="result-names"><b>${name(a)}</b> <em>contra</em> ${name(b)}</span>
      <span class="result-bar"><i style="width:${pct}%"></i></span>
      <span class="result-score num">${score}</span>
      <span class="result-note">${note}</span>
    </div>`;
}

function architectureSvg(): string {
  return `
    <figure class="arch">
      <svg viewBox="0 0 960 300" role="img" aria-label="Arquitectura: la interfaz en TypeScript usa las reglas en WebAssembly y envía las búsquedas a un Web Worker; ambos ejecutan el núcleo C++, al que se incrustan las redes entrenadas con PyTorch.">
        <defs>
          <marker id="arch-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" class="arch-head" />
          </marker>
        </defs>
        <g class="arch-box"><rect x="20" y="30" width="250" height="96" rx="8" />
          <text x="40" y="62" class="arch-k">TypeScript · Vite</text>
          <text x="40" y="90" class="arch-t">Interfaz</text>
          <text x="40" y="112" class="arch-s">tablero, paneles, reglas</text></g>
        <g class="arch-box"><rect x="355" y="30" width="250" height="96" rx="8" />
          <text x="375" y="62" class="arch-k">Web Worker</text>
          <text x="375" y="90" class="arch-t">Motores</text>
          <text x="375" y="112" class="arch-s">la búsqueda no bloquea la UI</text></g>
        <g class="arch-box accent"><rect x="20" y="180" width="585" height="96" rx="8" />
          <text x="40" y="212" class="arch-k">C++20 → WebAssembly (SIMD)</text>
          <text x="40" y="240" class="arch-t">Núcleo y motores</text>
          <text x="40" y="262" class="arch-s">bitboards · alfa-beta · MCTS · inferencia NNUE y ResNet</text></g>
        <g class="arch-box"><rect x="690" y="180" width="250" height="96" rx="8" />
          <text x="710" y="212" class="arch-k">Python · PyTorch</text>
          <text x="710" y="240" class="arch-t">Entrenamiento</text>
          <text x="710" y="262" class="arch-s">autojuego → redes cuantizadas</text></g>
        <g class="arch-box"><rect x="690" y="30" width="250" height="96" rx="8" />
          <text x="710" y="62" class="arch-k">chess_cli</text>
          <text x="710" y="90" class="arch-t">Autojuego</text>
          <text x="710" y="112" class="arch-s">datos, torneos, perft</text></g>
        <path d="M270 78 H352" class="arch-line" marker-end="url(#arch-arrow)" />
        <text x="311" y="66" class="arch-s arch-mid">mensajes</text>
        <path d="M145 126 V177" class="arch-line" marker-end="url(#arch-arrow)" />
        <path d="M480 126 V177" class="arch-line" marker-end="url(#arch-arrow)" />
        <path d="M815 126 V177" class="arch-line" marker-end="url(#arch-arrow)" />
        <path d="M690 228 H608" class="arch-line" marker-end="url(#arch-arrow)" />
        <text x="649" y="218" class="arch-s arch-mid">pesos</text>
      </svg>
    </figure>`;
}
