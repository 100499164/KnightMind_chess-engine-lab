// Página de inicio: KnightMind apoyado en un tablero donde dos motores juegan en directo mientras él lo
// comenta, seguido de la galería de motores, cómo está hecho y la escalera Elo.
import { fmt, t } from '../i18n';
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
const GREETING_MOODS: Mood[] = ['happy', 'idea', 'smug', 'think', 'focus'];
const GREETINGS: [Mood, string][] = t.landing.greetings.map((text, i) => [GREETING_MOODS[i % GREETING_MOODS.length], text]);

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
  /** Mientras la mascota saluda no se pisan sus frases con comentarios de la partida. */
  private greetUntil = 0;
  private lastComment: [Mood, string] = ['think', t.landing.preparing];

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

  /** `ready` se resuelve cuando termina la presentación inicial, si la hay. */
  enter(ready: Promise<void> = Promise.resolve()) {
    window.scrollTo({ top: 0 });
    // La partida en directo carga el módulo WebAssembly dos veces (reglas y worker): se espera a que la
    // página haya pintado y el navegador esté libre para no retrasar el contenido principal
    void ready.then(() =>
      whenIdle(() => {
        if (!this.root.hidden) void this.startLive();
      }),
    );
  }

  leave() {
    this.stopLive();
  }

  // ------------------------------------------------------------------ Mascota de la portada

  private setupHeroMascot() {
    const stage = this.root.querySelector<HTMLElement>('.hero-stage')!;
    const svg = stage.querySelector<SVGSVGElement>('.mascot')!;
    const eyes = svg.querySelector<SVGGElement>('.km-eyes')!;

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
      this.greetUntil = performance.now() + 4200;
      this.show(mood, text);
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        this.greetUntil = 0;
        this.show(...this.lastComment);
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
    this.comment('idle', t.landing.newGame(name(white), name(black)));

    while (this.running === token && played.length < MAX_PLIES) {
      const status = rules.status();
      if (status.result !== 'ongoing') {
        const draw = status.result === 'draw';
        const text = draw ? t.landing.draw : t.landing.wins(name(status.result === 'white' ? white : black));
        this.setResult(text);
        this.comment(draw ? 'smug' : 'happy', draw ? t.landing.drawComment : t.landing.winComment(text));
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
    this.setResult(t.landing.tooLong);
    this.comment('smug', t.landing.tooLongComment);
  }

  /** La mascota comenta la jugada que se acaba de hacer. */
  private commentMove(engine: string, san: string, score: Score | null) {
    const who = name(engine);
    const cp = score ? (score.mate !== null ? Math.sign(score.mate) * 10000 : score.cp) : this.lastEval;
    const swing = Math.abs(cp - this.lastEval);
    this.lastEval = cp;
    if (san.includes('#')) this.comment('happy', t.landing.mate(san, who));
    else if (score?.mate != null) this.comment('smug', t.landing.seesMate(who, Math.abs(score.mate)));
    else if (san.includes('+')) this.comment('wow', t.landing.check(who, san));
    else if (swing > 150) this.comment('wow', t.landing.swing(san));
    else if (san.includes('x')) this.comment('focus', t.landing.captures(who, san));
    else if (san.startsWith('O-O')) this.comment('idle', t.landing.castles(who));
    else this.comment('idle', t.landing.plays(who, san));
  }

  private comment(mood: Mood, text: string) {
    this.lastComment = [mood, text];
    if (performance.now() >= this.greetUntil) this.show(mood, text);
  }

  private show(mood: Mood, text: string) {
    setMood(this.root.querySelector('.hero-stage .mascot'), mood);
    const bubble = this.root.querySelector<HTMLElement>('#live-comment')!;
    if (bubble.textContent === text) return;
    bubble.textContent = text;
    bubble.classList.remove('pop');
    void bubble.offsetWidth; // reinicia la animación de entrada
    bubble.classList.add('pop');
  }

  private setThinking(turn: 'white' | 'black') {
    this.root.querySelectorAll<HTMLElement>('.live-player').forEach((el) => el.classList.toggle('thinking', el.dataset.side === turn));
  }

  private setPlayers(white: string, black: string) {
    const card = (id: string, side: string) => {
      const m = metaFor(id);
      return `<div class="live-player" data-side="${side}" style="--engine-accent:${m.accent}">
        <span class="live-piece ${side}" aria-hidden="true"></span>
        <span class="live-who"><b>${name(id)}</b><small>${eloOf(id)} Elo</small></span>
        <span class="live-think" aria-hidden="true"><i></i><i></i><i></i></span>
      </div>`;
    };
    this.root.querySelector('#live-players')!.innerHTML = card(white, 'white') + '<span class="live-vs">vs</span>' + card(black, 'black');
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
            <span class="pill reveal"><i></i>${t.landing.pill(N)}</span>
            <h1 class="hero-title display reveal" style="--d:80ms">${t.landing.heroTitle(cap(countWord(N)))}</h1>
            <p class="hero-lead reveal" style="--d:160ms">${t.landing.heroLead}</p>
            <div class="hero-actions reveal" style="--d:240ms">
              <a class="btn primary large" href="#/jugar">${t.landing.playNow} <span class="arrow-right">→</span></a>
              <a class="btn large" href="#/motores">${t.landing.meetEngines}</a>
            </div>
            <ul class="hero-badges reveal" style="--d:320ms">
              ${t.landing.badges.map((b) => `<li>${b}</li>`).join('')}
            </ul>
          </div>

          <figure class="hero-stage reveal" style="--d:120ms">
            <div class="stage-head">
              <span class="live-badge"><i></i>${t.landing.live}</span>
              <span id="live-score" class="num live-score" title="${t.landing.liveScore}">0.00</span>
            </div>
            <div id="live-players" class="live-players"></div>
            <div class="stage-board">
              <div id="live-evalbar" class="live-evalbar" aria-hidden="true"><i></i></div>
              <div class="board-frame live-frame"><div id="live-board"></div></div>
            </div>
            <div class="stage-mascot">
              <button class="hero-mascot-btn" type="button" aria-label="${t.landing.greet}">${mascotSvg({ className: 'alive', mood: 'think' })}</button>
              <p id="live-comment" class="bubble stage-bubble" aria-live="polite">${t.landing.preparing}</p>
            </div>
            <div id="live-moves" class="live-moves num"></div>
          </figure>
        </div>
        <a class="scroll-cue" href="#motores" aria-label="${t.landing.scrollCue}"><span></span></a>
      </section>

      <div class="ticker" aria-hidden="true"><div class="ticker-track">${ticker}${ticker}</div></div>

      <section class="section container home-stats">
        <div class="stat reveal"><b class="num" data-count="${N}">${N}</b><span>${t.landing.stats[0]}</span></div>
        <div class="stat reveal" style="--d:80ms"><b class="num" data-count="2" data-suffix=" M">2 M</b><span>${t.landing.stats[1]}</span></div>
        <div class="stat reveal" style="--d:160ms"><b class="num" data-count="25.5" data-decimals="1" data-suffix=" M">${fmt(25.5, 1)} M</b><span>${t.landing.stats[2]}</span></div>
        <div class="stat reveal" style="--d:240ms"><b class="num" data-count="${TOTAL_GAMES}">${TOTAL_GAMES}</b><span>${t.landing.stats[3]}</span></div>
      </section>

      <section class="section container" id="motores">
        <header class="section-head reveal">
          <span class="eyebrow">${t.landing.enginesEyebrow}</span>
          <h2 class="section-title display">${t.landing.enginesTitle}</h2>
          <p class="section-lead">${t.landing.enginesLead}</p>
        </header>
        <div class="engine-cards">${cards}</div>
      </section>

      <section class="section container">
        <header class="section-head reveal">
          <span class="eyebrow">${t.landing.howEyebrow}</span>
          <h2 class="section-title display">${t.landing.howTitle}</h2>
        </header>
        <div class="method">
          ${[ICONS.chip, ICONS.browser, ICONS.net]
            .map(
              (icon, i) => `<article class="reveal" style="--d:${i * 100}ms">
            <span class="method-icon" aria-hidden="true">${icon}</span>
            <h3 class="display">${t.landing.method[i][0]}</h3>
            <p>${t.landing.method[i][1]}</p>
          </article>`,
            )
            .join('')}
        </div>
        ${architectureSvg()}
      </section>

      <section class="section container">
        <header class="section-head reveal">
          <span class="eyebrow">${t.landing.ladderEyebrow}</span>
          <h2 class="section-title display">${t.landing.ladderTitle}</h2>
          <p class="section-lead">${t.landing.ladderLead(TOTAL_GAMES)}</p>
        </header>
        <div id="ladder" class="reveal"></div>
        <p class="ladder-note">${TOURNAMENT_NOTE()}</p>
      </section>

      <section class="section container">
        <header class="section-head reveal">
          <span class="eyebrow">${t.landing.modesEyebrow}</span>
          <h2 class="section-title display">${t.landing.modesTitle}</h2>
        </header>
        <div class="modes">
          ${(
            [
              ['#/jugar', 'focus'],
              ['#/jugar?modo=eve', 'think'],
              ['#/jugar?modo=ciegas', 'smug'],
              ['#/analisis', 'idea'],
              ['#/puzles', 'wow'],
            ] as [string, Mood][]
          )
            .map(
              ([href, mood], i) => `<a class="mode-card reveal" href="${href}" style="--d:${i * 100}ms">
            ${mascotSvg({ mood, className: 'mode-mascot' })}
            <h3 class="display">${t.landing.modes[i][0]}</h3>
            <p>${t.landing.modes[i][1]}</p>
            <span class="mode-go">${t.landing.modes[i][2]} <span class="arrow-right">→</span></span>
          </a>`,
            )
            .join('')}
        </div>
      </section>

      <section class="closing container reveal">
        <div class="closing-glow" aria-hidden="true"></div>
        ${mascotSvg({ mood: 'happy', className: 'closing-mascot' })}
        <h2 class="display">${t.landing.closingTitle}</h2>
        <p>${t.landing.closingText(cap(countWord(N)))}</p>
        <div class="hero-actions">
          <a class="btn primary large" href="#/jugar">${t.landing.closingPlay} <span class="arrow-right">→</span></a>
          <a class="btn large" href="#/motores">${t.landing.closingEngines}</a>
        </div>
      </section>

      <footer class="site-footer container">
        <button type="button" class="footer-intro" id="replay-intro">${t.landing.replayIntro}</button>
        <span class="footer-brand">${mascotSvg({ compact: true })}<span><span class="wordmark">Knight<b>Mind</b></span><small>${t.landing.footerTag}</small></span></span>
        <span>${t.landing.footerPieces}</span>
      </footer>`;
  }
}

const ICONS = {
  chip: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/></svg>',
  browser: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 6.5h.01M10 6.5h.01"/><path d="M10 13l-2 2 2 2M14 13l2 2-2 2"/></svg>',
  net: '<svg viewBox="0 0 24 24"><circle cx="5" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 7l3.5 3.5M7 17l3.5-3.5M13.5 10.5L17 7M13.5 13.5L17 17"/></svg>',
};

function architectureSvg(): string {
  const a = t.landing.arch;
  return `
    <figure class="arch reveal">
      <svg viewBox="0 0 960 300" role="img" aria-label="${a.label}">
        <defs>
          <marker id="arch-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" class="arch-head" />
          </marker>
        </defs>
        <g class="arch-box"><rect x="20" y="30" width="250" height="96" rx="10" />
          <text x="40" y="62" class="arch-k">TypeScript · Vite</text>
          <text x="40" y="90" class="arch-t">${a.ui[0]}</text>
          <text x="40" y="112" class="arch-s">${a.ui[1]}</text></g>
        <g class="arch-box"><rect x="355" y="30" width="250" height="96" rx="10" />
          <text x="375" y="62" class="arch-k">Web Worker</text>
          <text x="375" y="90" class="arch-t">${a.worker[0]}</text>
          <text x="375" y="112" class="arch-s">${a.worker[1]}</text></g>
        <g class="arch-box accent"><rect x="20" y="180" width="585" height="96" rx="10" />
          <text x="40" y="212" class="arch-k">C++20 → WebAssembly (SIMD)</text>
          <text x="40" y="240" class="arch-t">${a.core[0]}</text>
          <text x="40" y="262" class="arch-s">${a.core[1]}</text></g>
        <g class="arch-box"><rect x="690" y="180" width="250" height="96" rx="10" />
          <text x="710" y="212" class="arch-k">Python · PyTorch</text>
          <text x="710" y="240" class="arch-t">${a.training[0]}</text>
          <text x="710" y="262" class="arch-s">${a.training[1]}</text></g>
        <g class="arch-box"><rect x="690" y="30" width="250" height="96" rx="10" />
          <text x="710" y="62" class="arch-k">chess_cli</text>
          <text x="710" y="90" class="arch-t">${a.selfplay[0]}</text>
          <text x="710" y="112" class="arch-s">${a.selfplay[1]}</text></g>
        <path d="M270 78 H352" class="arch-line" marker-end="url(#arch-arrow)" />
        <text x="311" y="66" class="arch-s arch-mid">${a.messages}</text>
        <path d="M145 126 V177" class="arch-line" marker-end="url(#arch-arrow)" />
        <path d="M480 126 V177" class="arch-line" marker-end="url(#arch-arrow)" />
        <path d="M815 126 V177" class="arch-line" marker-end="url(#arch-arrow)" />
        <path d="M690 228 H608" class="arch-line" marker-end="url(#arch-arrow)" />
        <text x="649" y="218" class="arch-s arch-mid">${a.weights}</text>
      </svg>
    </figure>`;
}
