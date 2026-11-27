// Página de inicio: presentación de KnightMind con la mascota, una partida en directo entre dos motores
// comentada por ella, la galería de motores, cómo está hecho y la escalera Elo.
import { Board } from '../board/board';
import { mascotSvg, setMood, type Mood } from '../brand/mascot';
import { ENGINE_CONTENT } from '../data/engines';
import { RESULTS, eloOf } from '../data/results';
import { renderLadder } from '../ui/charts';
import { TOURNAMENT_NOTE, countWord } from './engines';
import { CancelledError, EngineClient } from '../engine/client';
import { metaFor } from '../engine/meta';
import { Rules, START_FEN } from '../engine/rules';
import { formatEval } from '../ui/analysis';
import { observeCounters, observeReveals, reducedMotion, spotlight } from '../ui/motion';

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

// Lo que dice la mascota al hacer clic en ella en la portada
const GREETINGS: [Mood, string][] = [
  ['happy', '¡Hola! Soy KnightMind. Aquí viven diez motores de ajedrez.'],
  ['idea', 'Todos están escritos desde cero en C++ y piensan dentro de tu navegador.'],
  ['smug', 'El más fuerte es la red NNUE. ¿Te atreves con ella?'],
  ['think', 'Si prefieres algo tranquilo, el Aleatorio no muerde.'],
  ['focus', 'Pulsa «Jugar ahora» y elige rival.'],
];

type Score = { cp: number; mate: number | null };

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const whenIdle = (fn: () => void) => {
  const run = () => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200));
  if (document.readyState === 'complete') run();
  else window.addEventListener('load', run, { once: true });
};
const name = (id: string) => ENGINE_CONTENT.find((e) => e.id === id)?.name ?? id;
const N = ENGINE_CONTENT.length;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const TOTAL_GAMES = RESULTS.engines.reduce((n, e) => n + e.games, 0) / 2;

export class LandingPage {
  private board: Board | null = null;
  private client: EngineClient | null = null;
  private rules: Rules | null = null;
  private running = 0; // token del bucle en directo
  private game = Math.floor(Math.random() * MATCHUPS.length);
  private greeting = 0;
  private lastEval = 0;

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = this.template();
    renderLadder(
      root.querySelector<HTMLElement>('#ladder')!,
      RESULTS.engines.map((e) => ({ ...e, name: name(e.id) })),
    );
    this.setupHeroMascot();
    spotlight(root, '.engine-card, .mode-card');
    observeReveals(root);
    observeCounters(root);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopLive();
      else if (!this.root.hidden) void this.startLive();
    });
  }

  enter() {
    window.scrollTo({ top: 0 });
    // La partida en directo carga el módulo WebAssembly dos veces (reglas y worker): se espera a que la
    // página haya pintado y el navegador esté libre para no retrasar el contenido principal
    whenIdle(() => {
      if (!this.root.hidden) void this.startLive();
    });
  }

  leave() {
    this.stopLive();
  }

  // ------------------------------------------------------------------ Mascota de la portada

  private setupHeroMascot() {
    const stage = this.root.querySelector<HTMLElement>('.hero-stage')!;
    const svg = stage.querySelector<SVGSVGElement>('.mascot')!;
    const eyes = svg.querySelector<SVGGElement>('.km-eyes')!;
    const bubble = this.root.querySelector<HTMLElement>('#hero-bubble')!;

    // Los ojos siguen al puntero, sin salirse de la visera
    if (!reducedMotion()) {
      let frame = 0;
      window.addEventListener('pointermove', (e) => {
        if (this.root.hidden || frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const r = svg.getBoundingClientRect();
          const dx = e.clientX - (r.left + r.width * 0.69);
          const dy = e.clientY - (r.top + r.height * 0.4);
          const d = Math.hypot(dx, dy) || 1;
          const k = Math.min(1, d / 400);
          eyes.style.transform = `translate(${((dx / d) * 5 * k).toFixed(2)}px, ${((dy / d) * 3 * k).toFixed(2)}px)`;
        });
      });
    }

    let timer = 0;
    const say = () => {
      const [mood, text] = GREETINGS[this.greeting++ % GREETINGS.length];
      setMood(svg, mood);
      bubble.textContent = text;
      bubble.classList.remove('show');
      void bubble.offsetWidth; // reinicia la animación de entrada
      bubble.classList.add('show');
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        setMood(svg, 'idle');
        bubble.classList.remove('show');
      }, 4200);
    };
    stage.querySelector('.hero-mascot-btn')!.addEventListener('click', say);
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
    this.lastEval = 0;
    this.board!.setPosition(rules.fen(), { animate: false });
    this.setPlayers(white, black);
    this.setMoves(sans);
    this.setEval({ cp: 0, mate: null });
    this.comment('idle', `Partida nueva: ${name(white)} con blancas contra ${name(black)}.`);

    while (this.running === token && played.length < MAX_PLIES) {
      const status = rules.status();
      if (status.result !== 'ongoing') {
        const draw = status.result === 'draw';
        const text = draw ? 'Tablas' : `Gana ${name(status.result === 'white' ? white : black)}`;
        this.setResult(text);
        this.comment(draw ? 'smug' : 'happy', draw ? '¡Tablas! Ninguno cede.' : `¡${text}! Buena partida.`);
        return;
      }
      const engine = status.turn === 'white' ? white : black;
      this.setThinking(status.turn);
      let score: Score | null = null;
      try {
        const res = await this.client!.search({
          startFen,
          moves: played,
          engine,
          movetimeMs: MOVETIME_MS,
          onInfo: (info) => {
            const sign = status.turn === 'white' ? 1 : -1;
            score = { cp: info.score * sign, mate: info.mate === null ? null : info.mate * sign };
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
        this.setMoves(sans);
        this.setEval(score);
        this.commentMove(engine, san, score);
      } catch (e) {
        if (!(e instanceof CancelledError)) console.error(e);
        return;
      }
    }
    this.setResult('Tablas por longitud');
    this.comment('smug', 'Demasiado larga: la dejamos en tablas.');
  }

  /** La mascota comenta la jugada que se acaba de hacer. */
  private commentMove(engine: string, san: string, score: Score | null) {
    const who = name(engine);
    const cp = score ? (score.mate !== null ? Math.sign(score.mate) * 10000 : score.cp) : this.lastEval;
    const swing = Math.abs(cp - this.lastEval);
    this.lastEval = cp;
    if (san.includes('#')) this.comment('happy', `¡${san}! Jaque mate de ${who}.`);
    else if (score?.mate != null) this.comment('smug', `${who} ya ve un mate en ${Math.abs(score.mate)}.`);
    else if (san.includes('+')) this.comment('wow', `¡Jaque! ${who} juega ${san}.`);
    else if (swing > 150) this.comment('wow', `¡Uy! Con ${san} la evaluación da un salto.`);
    else if (san.includes('x')) this.comment('focus', `${who} captura: ${san}.`);
    else if (san.startsWith('O-O')) this.comment('idle', `${who} enroca.`);
    else this.comment('idle', `${who} juega ${san}.`);
  }

  private comment(mood: Mood, text: string) {
    setMood(this.root.querySelector('#live-mascot .mascot'), mood);
    this.root.querySelector('#live-comment')!.textContent = text;
  }

  private setThinking(turn: 'white' | 'black') {
    this.root.querySelectorAll<HTMLElement>('.live-player').forEach((el) => el.classList.toggle('thinking', el.dataset.side === turn));
  }

  private setPlayers(white: string, black: string) {
    const card = (id: string, side: string) => {
      const m = metaFor(id);
      return `<div class="live-player" data-side="${side}" style="--engine-accent:${m.accent}">
        <span class="live-piece ${side}" aria-hidden="true"></span>
        <span class="live-who"><b>${name(id)}</b><small>${m.family} · ${eloOf(id)} Elo</small></span>
        <span class="live-think" aria-hidden="true"><i></i><i></i><i></i></span>
      </div>`;
    };
    this.root.querySelector('#live-players')!.innerHTML = card(white, 'white') + card(black, 'black');
  }

  private setEval(score: Score | null) {
    if (!score) return;
    this.root.querySelector('#live-score')!.textContent = formatEval(score);
    const cp = score.mate !== null ? Math.sign(score.mate) * 1000 : score.cp;
    const white = 50 + 50 * (2 / (1 + Math.exp(-cp / 250)) - 1);
    this.root.querySelector<HTMLElement>('#live-evalbar')!.style.setProperty('--white', `${white.toFixed(1)}%`);
  }

  private setMoves(sans: string[]) {
    const moves = this.root.querySelector('#live-moves')!;
    const last = sans.slice(-10);
    const offset = sans.length - last.length;
    moves.innerHTML = last
      .map((s, i) => {
        const ply = offset + i;
        return `${ply % 2 === 0 ? `<b>${ply / 2 + 1}.</b>` : ''}<span${i === last.length - 1 ? ' class="last"' : ''}>${s}</span>`;
      })
      .join(' ');
  }

  private setResult(text: string) {
    this.root.querySelectorAll('.live-player').forEach((el) => el.classList.remove('thinking'));
    this.root.querySelector('#live-moves')!.insertAdjacentHTML('beforeend', ` <span class="live-result">${text}</span>`);
  }

  // ------------------------------------------------------------------ Plantilla

  private template(): string {
    const strongest = [...RESULTS.engines].sort((a, b) => b.elo - a.elo)[0];
    const ticker = ENGINE_CONTENT.map((e) => {
      const m = metaFor(e.id);
      return `<span class="tick" style="--engine-accent:${m.accent}"><i></i>${e.name}<small>${m.family}</small><b class="num">${eloOf(e.id)}</b></span>`;
    }).join('');

    const cards = ENGINE_CONTENT.map((e, i) => {
      const m = metaFor(e.id);
      const elo = eloOf(e.id);
      return `
        <a class="engine-card reveal" href="#/motores/${e.id}" style="--engine-accent:${m.accent}; --d:${(i % 5) * 60}ms; --elo:${Math.max(2, (elo / strongest.elo) * 100).toFixed(1)}%">
          <span class="card-top"><span class="card-num num">${String(i + 1).padStart(2, '0')}</span><span class="card-family">${m.family}</span></span>
          <span class="card-name display">${e.name}</span>
          <span class="card-tagline">${e.tagline}</span>
          <span class="card-elo"><span class="card-bar"><i></i></span><b class="num">${elo}</b><small>Elo</small></span>
        </a>`;
    }).join('');

    return `
      <section class="hero">
        <div class="hero-bg" aria-hidden="true"><div class="hero-floor"></div></div>
        <div class="hero-inner container">
          <div class="hero-copy">
            <span class="pill reveal"><i></i>Chess engine lab · ${N} motores · C++ → WebAssembly</span>
            <h1 class="hero-title display reveal" style="--d:80ms">${cap(countWord(N))} mentes artificiales. <em>Un tablero.</em></h1>
            <p class="hero-lead reveal" style="--d:160ms">
              KnightMind es un laboratorio de motores de ajedrez: desde una jugada al azar hasta redes neuronales
              entrenadas jugando contra sí mismas. Todos escritos desde cero en C++ y ejecutándose en tu navegador.
            </p>
            <div class="hero-actions reveal" style="--d:240ms">
              <a class="btn primary large" href="#/jugar">Jugar ahora <span class="arrow-right">→</span></a>
              <a class="btn large" href="#/motores">Conoce los motores</a>
            </div>
            <ul class="hero-badges reveal" style="--d:320ms">
              <li><b>0</b> servidores</li><li><b>0</b> librerías de ajedrez</li><li><b>100 %</b> código propio</li>
            </ul>
          </div>

          <div class="hero-stage reveal" style="--d:120ms">
            <div class="hero-ring" aria-hidden="true"></div>
            <div class="hero-checker" aria-hidden="true"></div>
            <button class="hero-mascot-btn" type="button" aria-label="Saludar a KnightMind">${mascotSvg({ className: 'alive', mood: 'idle' })}</button>
            <p id="hero-bubble" class="bubble hero-bubble" role="status"></p>
            <span class="orbit o1" aria-hidden="true"><b class="num">${strongest.elo}</b> Elo · ${name(strongest.id)}</span>
            <span class="orbit o2" aria-hidden="true"><b class="num">2 M</b> nodos/s</span>
            <span class="orbit o3" aria-hidden="true"><b class="num">25,5 M</b> posiciones</span>
          </div>
        </div>
        <a class="scroll-cue" href="#en-directo" aria-label="Bajar a la partida en directo"><span></span></a>
      </section>

      <div class="ticker" aria-hidden="true"><div class="ticker-track">${ticker}${ticker}</div></div>

      <section class="section container stats">
        <div class="stat reveal"><b class="num" data-count="${N}">${N}</b><span>motores propios, del azar a redes neuronales</span></div>
        <div class="stat reveal" style="--d:80ms"><b class="num" data-count="2" data-suffix=" M">2 M</b><span>nodos por segundo en tu navegador</span></div>
        <div class="stat reveal" style="--d:160ms"><b class="num" data-count="25.5" data-decimals="1" data-suffix=" M">25,5 M</b><span>posiciones de autojuego para entrenar</span></div>
        <div class="stat reveal" style="--d:240ms"><b class="num" data-count="${TOTAL_GAMES}">${TOTAL_GAMES}</b><span>partidas en el torneo que los ordena</span></div>
      </section>

      <section class="section container live" id="en-directo">
        <div class="live-copy reveal">
          <span class="eyebrow">En directo</span>
          <h2 class="section-title display">Míralos <em>pensar</em>.</h2>
          <p class="section-lead">Dos motores juegan ahora mismo en tu navegador, sin servidor. KnightMind comenta
            cada jugada: los jaques, las capturas y los momentos en que la evaluación da un vuelco.</p>
          <div id="live-players" class="live-players"></div>
          <div class="live-commentary">
            <div id="live-mascot" class="live-mascot">${mascotSvg({ mood: 'think' })}</div>
            <p id="live-comment" class="bubble live-bubble" aria-live="polite">Preparando el tablero…</p>
          </div>
          <div class="live-meta"><span class="eyebrow">Evaluación</span><span id="live-score" class="num live-score">0.00</span></div>
          <div id="live-moves" class="live-moves num"></div>
        </div>
        <figure class="live-stage reveal" style="--d:120ms">
          <div id="live-evalbar" class="live-evalbar" aria-hidden="true"><i></i></div>
          <div class="board-frame live-frame"><div id="live-board"></div></div>
        </figure>
      </section>

      <section class="section container" id="motores">
        <header class="section-head reveal">
          <span class="eyebrow">Los motores</span>
          <h2 class="section-title display">De lanzar una moneda a una <em>red neuronal</em>.</h2>
          <p class="section-lead">Cada motor es una idea distinta de la inteligencia artificial aplicada a los juegos.
            Ordenados de más débil a más fuerte según un torneo entre todos ellos.</p>
        </header>
        <div class="engine-cards">${cards}</div>
      </section>

      <section class="section container">
        <header class="section-head reveal">
          <span class="eyebrow">Cómo está hecho</span>
          <h2 class="section-title display">Sin librerías de ajedrez. Sin <em>servidores</em>.</h2>
        </header>
        <div class="method">
          <article class="reveal">
            <span class="method-icon" aria-hidden="true">${ICONS.chip}</span>
            <h3 class="display">Reglas en C++</h3>
            <p>Bitboards de 64 bits y <i>magic bitboards</i> para los ataques de las piezas deslizantes. El generador
              de jugadas se valida con <i>perft</i>: 119 060 324 posiciones a profundidad 6 desde la inicial,
              exactamente las que tiene que haber.</p>
          </article>
          <article class="reveal" style="--d:100ms">
            <span class="method-icon" aria-hidden="true">${ICONS.browser}</span>
            <h3 class="display">Del C++ al navegador</h3>
            <p>Emscripten compila el núcleo y los motores a WebAssembly con SIMD de 128 bits. Las reglas viven en el
              hilo principal y los motores piensan en un Web Worker: la página nunca se congela.</p>
          </article>
          <article class="reveal" style="--d:200ms">
            <span class="method-icon" aria-hidden="true">${ICONS.net}</span>
            <h3 class="display">Redes entrenadas en casa</h3>
            <p>Los motores juegan millones de posiciones contra sí mismos, PyTorch entrena las redes en una GPU y los
              pesos se cuantizan y se incrustan en el binario. La inferencia es código C++ propio.</p>
          </article>
        </div>
        ${architectureSvg()}
      </section>

      <section class="section container">
        <header class="section-head reveal">
          <span class="eyebrow">La escalera</span>
          <h2 class="section-title display">Medido, no <em>supuesto</em>.</h2>
          <p class="section-lead">Elo relativo de cada motor en un torneo de ${TOTAL_GAMES} partidas entre todos ellos.</p>
        </header>
        <div id="ladder" class="reveal"></div>
        <p class="ladder-note">${TOURNAMENT_NOTE()}</p>
      </section>

      <section class="section container">
        <header class="section-head reveal">
          <span class="eyebrow">Modos de juego</span>
          <h2 class="section-title display">Elige cómo <em>jugar</em>.</h2>
        </header>
        <div class="modes">
          <a class="mode-card reveal" href="#/jugar">
            ${mascotSvg({ mood: 'focus', className: 'mode-mascot' })}
            <h3 class="display">Contra un motor</h3>
            <p>Elige rival, reloj y ayudas: barra de evaluación, flechas, pistas y deshacer, cada una a tu gusto.</p>
            <span class="mode-go">Jugar <span class="arrow-right">→</span></span>
          </a>
          <a class="mode-card reveal" href="#/jugar?modo=eve" style="--d:100ms">
            ${mascotSvg({ mood: 'think', className: 'mode-mascot' })}
            <h3 class="display">Motor contra motor</h3>
            <p>Enfrenta dos motores y mira su análisis en directo: profundidad, nodos y línea principal.</p>
            <span class="mode-go">Enfrentar <span class="arrow-right">→</span></span>
          </a>
          <a class="mode-card reveal" href="#/jugar?modo=ciegas" style="--d:200ms">
            ${mascotSvg({ mood: 'smug', className: 'mode-mascot' })}
            <h3 class="display">A ciegas</h3>
            <p>Sin tablero ni historial: el motor te dice su jugada, en texto o en voz alta, y tú escribes la tuya.</p>
            <span class="mode-go">Atreverse <span class="arrow-right">→</span></span>
          </a>
        </div>
      </section>

      <section class="closing container reveal">
        <div class="closing-glow" aria-hidden="true"></div>
        ${mascotSvg({ mood: 'happy', className: 'closing-mascot' })}
        <h2 class="display">¿Quién gana? <em>Compruébalo tú.</em></h2>
        <p>${cap(countWord(N))} rivales te esperan, del que juega al azar a la red que entrenó con 25 millones de posiciones.</p>
        <div class="hero-actions">
          <a class="btn primary large" href="#/jugar">Empezar una partida <span class="arrow-right">→</span></a>
          <a class="btn large" href="#/motores">Ver los motores</a>
        </div>
      </section>

      <footer class="site-footer container">
        <span class="footer-brand">${mascotSvg({ compact: true })}<span><span class="wordmark">Knight<b>Mind</b></span><small>Laboratorio de motores de ajedrez en C++, WebAssembly y PyTorch.</small></span></span>
        <span>Piezas «cburnett» de Colin M. L. Burnett (GPLv2+ / CC BY-SA 3.0).</span>
      </footer>`;
  }
}

const ICONS = {
  chip: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/></svg>',
  browser: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 6.5h.01M10 6.5h.01"/><path d="M10 13l-2 2 2 2M14 13l2 2-2 2"/></svg>',
  net: '<svg viewBox="0 0 24 24"><circle cx="5" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 7l3.5 3.5M7 17l3.5-3.5M13.5 10.5L17 7M13.5 13.5L17 17"/></svg>',
};

function architectureSvg(): string {
  return `
    <figure class="arch reveal">
      <svg viewBox="0 0 960 300" role="img" aria-label="Arquitectura: la interfaz en TypeScript usa las reglas en WebAssembly y envía las búsquedas a un Web Worker; ambos ejecutan el núcleo C++, al que se incrustan las redes entrenadas con PyTorch.">
        <defs>
          <marker id="arch-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" class="arch-head" />
          </marker>
        </defs>
        <g class="arch-box"><rect x="20" y="30" width="250" height="96" rx="10" />
          <text x="40" y="62" class="arch-k">TypeScript · Vite</text>
          <text x="40" y="90" class="arch-t">Interfaz</text>
          <text x="40" y="112" class="arch-s">tablero, paneles, reglas</text></g>
        <g class="arch-box"><rect x="355" y="30" width="250" height="96" rx="10" />
          <text x="375" y="62" class="arch-k">Web Worker</text>
          <text x="375" y="90" class="arch-t">Motores</text>
          <text x="375" y="112" class="arch-s">la búsqueda no bloquea la UI</text></g>
        <g class="arch-box accent"><rect x="20" y="180" width="585" height="96" rx="10" />
          <text x="40" y="212" class="arch-k">C++20 → WebAssembly (SIMD)</text>
          <text x="40" y="240" class="arch-t">Núcleo y motores</text>
          <text x="40" y="262" class="arch-s">bitboards · alfa-beta · MCTS · inferencia NNUE y ResNet</text></g>
        <g class="arch-box"><rect x="690" y="180" width="250" height="96" rx="10" />
          <text x="710" y="212" class="arch-k">Python · PyTorch</text>
          <text x="710" y="240" class="arch-t">Entrenamiento</text>
          <text x="710" y="262" class="arch-s">autojuego → redes cuantizadas</text></g>
        <g class="arch-box"><rect x="690" y="30" width="250" height="96" rx="10" />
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
