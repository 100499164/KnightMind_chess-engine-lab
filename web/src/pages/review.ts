// Análisis de partidas (#/analisis): se pega un PGN o llega la partida recién jugada, NNUE evalúa cada
// posición y se clasifica cada jugada. Todo ocurre en el navegador con los motores propios.
import { fmt, t } from '../i18n';
import { Board, squareIndex } from '../board/board';
import { mascotSvg, setMood, type Mood } from '../brand/mascot';
import { CancelledError, EngineClient } from '../engine/client';
import { START_FEN, type Rules } from '../engine/rules';
import type { AnalysisLine, Color, LegalMove, MoveFacts } from '../engine/types';
import { moveStory } from '../game/move-story';
import { bookInfo, loadOpenings, type BookInfo } from '../game/openings';
import { parsePgn, resolveSans, writePgn } from '../game/pgn';
import {
  CLASS_INFO,
  CLASS_ORDER,
  KEY_CLASSES,
  MATED,
  PHASES,
  flip,
  phaseAccuracy,
  phaseOf,
  reviewMove,
  summarize,
  winPercent,
  type MoveClass,
  type MoveReview,
  type SideEval,
} from '../game/review';
import { classIcon } from '../ui/class-icons';
import { CALIBRATION, performance } from '../game/performance';
import { EvalBar, EvalGraph, formatEval, type WhiteEval } from '../ui/analysis';
import { eloOf } from '../data/results';

/** Clave con la que la vista de juego deja la partida para analizarla. */
export const REVIEW_HANDOFF_KEY = 'review-pgn';

const ENGINE = 'nnue';
const DEPTHS = [
  { id: 'fast', label: t.review.depths[0][0], detail: t.review.depths[0][1], ms: 300 },
  { id: 'deep', label: t.review.depths[1][0], detail: t.review.depths[1][1], ms: 1000 },
];

// La «partida de la ópera» (Morphy, París 1858): corta, brillante y con errores claros del bando negro
const SAMPLE = `[Event "${t.review.sampleEvent}"]
[Site "${t.review.sampleSite}"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "${t.review.sampleBlack}"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

interface Ply {
  move: LegalMove;
  fen: string; // posición tras la jugada
  check: number | null;
}

// Clases que se marcan en la lista de jugadas (las normales no, para no llenarla de iconos)
const LISTED: MoveClass[] = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'];
// Con estas no hace falta enseñar otra jugada mejor
const NO_BETTER: MoveClass[] = ['brilliant', 'great', 'best', 'book', 'forced'];

// Jugadas que se pueden volver a intentar
const RETRY: MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];
// Puntos de probabilidad que se pueden perder respecto a la mejor para dar el intento por bueno
const RETRY_TOLERANCE = 3;

/** Intento de mejorar una jugada de la partida. */
interface RetryState {
  ply: number; // cursor de la jugada que se reintenta (1 = la primera)
  fen: string;
  color: Color;
  legal: LegalMove[];
  played: string;
  best: AnalysisLine;
  before: SideEval;
  status: 'try' | 'checking' | 'done';
  title: string;
  text: string;
  mood: Mood;
  hint: boolean;
  timer: number;
}

/** Variante del motor que se está reproduciendo en el tablero. */
interface LineView {
  ply: number; // jugada de la partida desde cuya posición previa sale la línea
  sans: string[];
  steps: { fen: string; move: LegalMove; check: number | null }[];
  index: number; // cuántas jugadas de la línea se muestran
  timer: number;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class ReviewPage {
  private built = false;
  private board!: Board;
  private evalBar!: EvalBar;
  private graph!: EvalGraph;
  private client: EngineClient | null = null;
  private token = 0;

  // Partida cargada
  private headers: Record<string, string> = {};
  private result = '*';
  private startFen = START_FEN;
  private plies: Ply[] = [];
  private terminal: (SideEval | null)[] = []; // evaluación fija de las posiciones finales (mate, tablas)
  private turns: Color[] = []; // bando que mueve en cada posición
  // Resultados del análisis, por posición (0 = inicial) y por jugada
  private evals: (SideEval | null)[] = [];
  private bests: (AnalysisLine | null)[] = [];
  private seconds: (AnalysisLine | null)[] = [];
  private facts: (MoveFacts | null)[] = [];
  private reviews: (MoveReview | null)[] = [];
  private cursor = 0;
  private analyzing = false;
  private orientation: Color = 'white';
  private book: BookInfo = { bookPlies: 0, opening: null };
  private line: LineView | null = null;
  private retry: RetryState | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly getRules: () => Promise<Rules>,
  ) {
    window.addEventListener('keydown', (e) => {
      if (this.host.hidden || !this.plies.length) return;
      if ((e.target as HTMLElement).closest('textarea, input, select')) return;
      if (e.key === 'ArrowLeft') this.goTo(this.cursor - 1);
      else if (e.key === 'ArrowRight') this.goTo(this.cursor + 1);
      else if (e.key === 'Home') this.goTo(0);
      else if (e.key === 'End') this.goTo(this.plies.length);
      else return;
      e.preventDefault();
    });
  }

  async enter() {
    this.build();
    const handoff = sessionStorage.getItem(REVIEW_HANDOFF_KEY);
    if (handoff) {
      sessionStorage.removeItem(REVIEW_HANDOFF_KEY);
      this.q<HTMLTextAreaElement>('#review-pgn').value = handoff;
      await this.load(handoff);
    }
  }

  leave() {
    this.stop();
    this.stopLine();
    this.stopRetry();
  }

  // ------------------------------------------------------------------ Plantilla

  private build() {
    if (this.built) return;
    this.built = true;
    this.host.innerHTML = `
      <div class="review">
        <header class="page-head container review-head">
          <span class="eyebrow">${t.review.eyebrow}</span>
          <h1 class="page-title display">${t.review.title}</h1>
          <p class="section-lead">${t.review.lead}</p>
        </header>

        <section class="panel review-input container" aria-label="${t.review.inputLabel}">
          <label class="review-label" for="review-pgn">${t.review.pgnLabel}</label>
          <textarea id="review-pgn" rows="5" spellcheck="false" placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 …"></textarea>
          <div class="review-actions">
            <div class="segmented" role="radiogroup" aria-label="${t.review.depth}">
              ${DEPTHS.map(
                (d, i) => `<button type="button" class="seg${i === 0 ? ' active' : ''}" data-depth="${d.ms}" role="radio" aria-checked="${i === 0}">
                  ${d.label} <small>${d.detail}</small></button>`,
              ).join('')}
            </div>
            <button type="button" class="btn ghost" id="review-sample">${t.review.sample}</button>
            <button type="button" class="btn primary" id="review-run">${t.review.run}</button>
          </div>
          <p class="review-error" id="review-error" role="alert" hidden></p>
          <p class="review-note">${t.review.note(eloOf(ENGINE))}</p>
        </section>

        <div class="play-layout review-layout" id="review-layout" hidden>
          <div class="play-main">
            <div class="player" id="review-top"></div>
            <div class="board-row">
              <div id="review-evalbar"></div>
              <div class="board-frame"><div id="review-board"></div></div>
            </div>
            <div class="player" id="review-bottom"></div>
            <div class="board-controls">
              <div class="moves-nav">
                <button class="btn small icon" data-nav-review="first" title="${t.common.first}" aria-label="${t.common.first}">⏮</button>
                <button class="btn small icon" data-nav-review="prev" title="${t.common.prevKey}" aria-label="${t.common.prev}">◀</button>
                <button class="btn small icon" data-nav-review="next" title="${t.common.nextKey}" aria-label="${t.common.next}">▶</button>
                <button class="btn small icon" data-nav-review="last" title="${t.common.last}" aria-label="${t.common.last}">⏭</button>
              </div>
              <div class="key-nav">
                <button class="btn small" data-key="prev" title="${t.review.keyPrev}" aria-label="${t.review.keyPrev}">◂ ${t.review.key}</button>
                <button class="btn small" data-key="next" title="${t.review.keyNext}" aria-label="${t.review.keyNext}">${t.review.key} ▸</button>
              </div>
              <button class="btn small" id="review-flip">${t.common.flip}</button>
              <button class="btn small" id="review-export" disabled>${t.review.exportPgn}</button>
            </div>
          </div>

          <aside class="side">
            <section class="panel review-coach" aria-live="polite">
              <div class="review-mascot">${mascotSvg({ mood: 'idle', className: 'alive' })}</div>
              <div class="review-bubble">
                <p class="review-class" id="review-class"></p>
                <p class="review-comment" id="review-comment"></p>
                <p class="review-line" id="review-line-moves" hidden></p>
                <div class="coach-actions">
                  <button type="button" class="btn small" id="review-line" hidden>${t.review.showLine}</button>
                  <button type="button" class="btn small primary" id="review-retry" hidden>${t.review.retry.button}</button>
                  <button type="button" class="btn small" data-retry="hint" hidden>${t.review.retry.hint}</button>
                  <button type="button" class="btn small" data-retry="solution" hidden>${t.review.retry.solution}</button>
                  <button type="button" class="btn small primary" data-retry="next" hidden>${t.review.retry.next}</button>
                  <button type="button" class="btn small" data-retry="exit" hidden>${t.review.retry.exit}</button>
                </div>
              </div>
            </section>
            <section class="panel review-progress" id="review-progress" hidden>
              <div class="panel-body">
                <div class="progress-row"><span id="review-progress-text">${t.review.analysing}</span>
                  <button class="btn small ghost" id="review-cancel">${t.review.stop}</button></div>
                <div class="progress"><i id="review-progress-bar"></i></div>
              </div>
            </section>
            <section class="panel">
              <div class="panel-head"><span class="panel-title">${t.review.summary}</span></div>
              <div class="panel-body review-summary" id="review-summary"></div>
            </section>
            <section class="panel">
              <div class="panel-head"><span class="panel-title">${t.review.evaluation}</span></div>
              <div class="panel-body"><div id="review-graph"></div></div>
            </section>
            <section class="panel">
              <div class="panel-head"><span class="panel-title">${t.review.moves}</span>
                <span class="review-opening" id="review-opening" title="${t.review.opening}" hidden></span></div>
              <div class="panel-body"><div class="moves review-moves" id="review-moves" tabindex="0" role="region" aria-label="${t.review.moves}"></div></div>
            </section>
          </aside>
        </div>
      </div>`;

    this.board = new Board(this.q('#review-board'), { onMove: (uci) => void this.onRetryMove(uci) });
    this.board.setInteractive(null, []);
    this.evalBar = new EvalBar(this.q('#review-evalbar'));
    this.graph = new EvalGraph(this.q('#review-graph'), (ply) => this.goTo(ply + 1));

    this.q('#review-run').addEventListener('click', () => void this.load(this.q<HTMLTextAreaElement>('#review-pgn').value));
    this.q('#review-sample').addEventListener('click', () => {
      this.q<HTMLTextAreaElement>('#review-pgn').value = SAMPLE;
      void this.load(SAMPLE);
    });
    this.q('#review-cancel').addEventListener('click', () => this.stop());
    this.q('#review-flip').addEventListener('click', () => {
      this.orientation = this.orientation === 'white' ? 'black' : 'white';
      this.board.setOrientation(this.orientation);
      this.renderPlayers();
    });
    this.q('#review-export').addEventListener('click', () => void this.copyAnnotated());
    this.q('#review-line').addEventListener('click', () => (this.line ? this.goTo(this.cursor) : void this.showLine()));
    this.q('#review-retry').addEventListener('click', () => void this.startRetry());
    this.host.querySelectorAll<HTMLButtonElement>('[data-retry]').forEach((b) =>
      b.addEventListener('click', () => this.retryAction(b.dataset.retry!)),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((b) =>
      b.addEventListener('click', () => this.goToKey(b.dataset.key === 'next' ? 1 : -1)),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-depth]').forEach((b) =>
      b.addEventListener('click', () => {
        this.host.querySelectorAll<HTMLButtonElement>('[data-depth]').forEach((x) => {
          x.classList.toggle('active', x === b);
          x.setAttribute('aria-checked', String(x === b));
        });
      }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-nav-review]').forEach((b) =>
      b.addEventListener('click', () => {
        const to = { first: 0, prev: this.cursor - 1, next: this.cursor + 1, last: this.plies.length }[b.dataset.navReview!]!;
        this.goTo(to);
      }),
    );
    this.q('#review-moves').addEventListener('click', (e) => {
      const ply = (e.target as HTMLElement).closest<HTMLElement>('[data-ply]')?.dataset.ply;
      if (ply) this.goTo(Number(ply));
    });
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.host.querySelector<T>(sel)!;
  }

  // ------------------------------------------------------------------ Carga

  private async load(text: string) {
    this.stop();
    const error = this.q('#review-error');
    error.hidden = true;
    const game = parsePgn(text);
    // Al menos algo con forma de jugada (e4, Nf3, exd5, O-O, e8=Q…) para no confundir texto cualquiera
    const looksLikeMove = /^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=?[QRBN])?|[O0]-[O0](-[O0])?)[+#]?$/;
    if (!game.sans.some((s) => looksLikeMove.test(s))) {
      this.showError(t.review.noMoves);
      return;
    }
    const rules = await this.getRules();
    const startFen = game.headers.FEN ?? START_FEN;
    if (!rules.load(startFen)) {
      this.showError(t.review.badFen);
      return;
    }
    // Resolver cada SAN contra las jugadas legales y guardar las posiciones
    const plies: Ply[] = [];
    const terminal: (SideEval | null)[] = [];
    const turns: Color[] = [];
    const record = () => {
      const st = rules.status();
      turns.push(st.turn);
      if (st.result === 'ongoing') terminal.push(null);
      else terminal.push(st.reason === 'checkmate' ? MATED : { cp: 0, mate: null });
      return st;
    };
    record();
    const resolved = resolveSans(game.sans, (played) => {
      const last = played[played.length - 1];
      if (last && plies.length < played.length) {
        rules.play(last.uci);
        const st = record();
        plies.push({ move: last, fen: rules.fen(), check: st.inCheck ? rules.kingSquare() : null });
      }
      return rules.legalMoves();
    });
    if (!resolved.ok) {
      const n = Math.floor(resolved.ply / 2) + 1;
      this.showError(
        t.review.badMove(`${n}${resolved.ply % 2 ? '…' : '.'}`, resolved.san, resolved.reason === 'ambiguous'),
      );
      return;
    }
    // La última jugada resuelta aún no se ha aplicado
    const last = resolved.moves[resolved.moves.length - 1];
    rules.play(last.uci);
    const st = record();
    plies.push({ move: last, fen: rules.fen(), check: st.inCheck ? rules.kingSquare() : null });

    this.headers = game.headers;
    this.result = game.result;
    this.startFen = startFen;
    this.plies = plies;
    this.terminal = terminal;
    this.turns = turns;
    this.evals = terminal.map((t) => t);
    this.bests = terminal.map(() => null);
    this.seconds = terminal.map(() => null);
    this.facts = plies.map(() => null);
    this.reviews = plies.map(() => null);
    this.book = { bookPlies: 0, opening: null };
    this.renderOpening();
    const fens = [startFen, ...plies.map((p) => p.fen)];
    void loadOpenings().then((openings) => {
      if (this.plies !== plies) return;  // se cargó otra partida mientras tanto
      this.book = bookInfo(openings, fens, startFen === START_FEN);
      this.renderOpening();
      this.plies.forEach((_, k) => this.reviewPly(k));
      this.renderAnalysis();
    });
    this.q('#review-layout').hidden = false;
    this.q<HTMLButtonElement>('#review-export').disabled = true;
    this.renderPlayers();
    this.goTo(0);
    this.q('#review-layout').scrollIntoView({ behavior: 'smooth', block: 'start' });
    await this.analyze();
  }

  private showError(msg: string) {
    const error = this.q('#review-error');
    error.textContent = msg;
    error.hidden = false;
  }

  // ------------------------------------------------------------------ Análisis

  private async analyze() {
    const token = ++this.token;
    const movetimeMs = Number(this.host.querySelector<HTMLElement>('[data-depth].active')?.dataset.depth ?? 300);
    this.client ??= new EngineClient();
    this.client.newGame();
    this.analyzing = true;
    this.q('#review-progress').hidden = false;
    const ucis = this.plies.map((p) => p.move.uci);
    const total = this.evals.length;
    try {
      for (let i = 0; i < total; i++) {
        if (token !== this.token) return;
        this.progress(i, total);
        if (!this.terminal[i]) {
          // Dos tercios del tiempo para la mejor jugada y el resto para la segunda (¿era la única buena?)
          const res = await this.client.analyze(this.startFen, ucis.slice(0, i), Math.round((movetimeMs * 2) / 3), Math.round(movetimeMs / 3));
          if (token !== this.token) return;
          const best = res.best;
          this.evals[i] = best ? { cp: best.score, mate: best.mate } : { cp: 0, mate: null };
          this.bests[i] = best;
          this.seconds[i] = res.second;
        }
        if (i > 0) {
          const k = i - 1;
          this.facts[k] = await this.client.facts(this.startFen, ucis.slice(0, k), ucis[k], this.bests[k]?.pv ?? [], this.bests[i]?.pv ?? []);
          if (token !== this.token) return;
          this.reviewPly(k);
        }
        this.renderAnalysis();
      }
      this.progress(total, total);
      this.q<HTMLButtonElement>('#review-export').disabled = false;
    } catch (e) {
      if (!(e instanceof CancelledError)) throw e;
    } finally {
      if (token === this.token) {
        this.analyzing = false;
        this.q('#review-progress').hidden = true;
        this.renderComment();
      }
    }
  }

  private reviewPly(k: number) {
    const before = this.evals[k];
    const next = this.evals[k + 1];
    if (!before || !next) return;
    const second = this.seconds[k];
    const prev = k > 0 ? this.plies[k - 1].move : null;
    const move = this.plies[k].move;
    const prevCls = k > 0 ? this.reviews[k - 1]?.cls : undefined;
    this.reviews[k] = reviewMove({
      before,
      after: flip(next),
      isBest: this.bests[k]?.uci === move.uci,
      second: second ? { cp: second.score, mate: second.mate } : null,
      book: k < this.book.bookPlies,
      recapture: !!prev && prev.capture && prev.to === move.to,
      opponentErred: prevCls === 'mistake' || prevCls === 'blunder' || prevCls === 'miss',
      facts: this.facts[k],
    });
  }

  private stop() {
    this.token++;
    if (this.analyzing) this.client?.cancel();
    this.analyzing = false;
    if (this.built) this.q('#review-progress').hidden = true;
  }

  private progress(done: number, total: number) {
    this.q('#review-progress-text').textContent = done < total ? t.review.progress(done + 1, total) : t.review.done;
    this.q('#review-progress-bar').style.transform = `scaleX(${done / total})`;
  }

  // ------------------------------------------------------------------ Navegación y pintado

  private goTo(ply: number) {
    this.stopLine();
    this.stopRetry();
    this.cursor = Math.max(0, Math.min(this.plies.length, ply));
    const p = this.cursor > 0 ? this.plies[this.cursor - 1] : null;
    this.board.setPosition(p ? p.fen : this.startFen, {
      lastMove: p ? [p.move.from, p.move.to] : null,
      check: p ? p.check : null,
      animate: true,
    });
    this.renderAnalysis();
  }

  /** Botones del bocadillo: ver la línea del motor, reintentar la jugada y las ayudas del reintento. */
  private renderActions() {
    const k = this.cursor;
    const r = k > 0 ? this.reviews[k - 1] : null;
    const pv = k > 0 ? this.bests[k - 1]?.pv : undefined;
    const retry = this.retry;
    const lineBtn = this.q<HTMLButtonElement>('#review-line');
    lineBtn.hidden = !!retry || !pv || pv.length < 1 || !r;
    lineBtn.textContent = this.line ? t.review.backToGame : r && NO_BETTER.includes(r.cls) ? t.review.showEngineLine : t.review.showLine;
    this.q('#review-retry').hidden = !!retry || !!this.line || this.analyzing || !r || !RETRY.includes(r.cls) || !this.bests[k - 1];
    const tool = (name: string, visible: boolean) => (this.q(`[data-retry="${name}"]`).hidden = !visible);
    tool('hint', retry?.status === 'try' && !retry.hint);
    tool('solution', retry?.status === 'try');
    tool('next', retry?.status === 'done' && this.nextRetry(retry.ply, retry.color) !== null);
    tool('exit', !!retry);
  }

  /** Siguiente jugada reintentable del mismo bando a partir de `ply`, o null. */
  private nextRetry(ply: number, color: Color): number | null {
    for (let i = ply; i < this.reviews.length; i++) {
      const r = this.reviews[i];
      if (r && RETRY.includes(r.cls) && this.turns[i] === color && this.bests[i]) return i + 1;
    }
    return null;
  }

  /** Vuelve a la posición anterior a la jugada actual para que el usuario busque una mejor. */
  private async startRetry() {
    const k = this.cursor;
    const best = this.bests[k - 1];
    const before = this.evals[k - 1];
    if (k < 1 || !best || !before || this.analyzing) return;
    const rules = await this.getRules();
    const fen = k === 1 ? this.startFen : this.plies[k - 2].fen;
    if (!rules.load(fen) || this.cursor !== k) return;
    const color = this.turns[k - 1];
    const played = this.plies[k - 1].move;
    this.stopLine();
    this.retry = {
      ply: k,
      fen,
      color,
      legal: rules.legalMoves(),
      played: played.uci,
      best,
      before,
      status: 'try',
      title: t.review.retry.title(color === 'white' ? t.common.white : t.common.black),
      text: t.review.retry.prompt(played.san),
      mood: 'focus',
      hint: false,
      timer: 0,
    };
    this.showRetryPosition();
    this.renderComment();
  }

  private showRetryPosition() {
    const r = this.retry;
    if (!r) return;
    const prev = r.ply > 1 ? this.plies[r.ply - 2] : null;
    this.board.setBadge(null);
    this.board.setArrows([]);
    this.board.setHeat(r.hint ? [{ sq: squareIndex(r.best.uci.slice(0, 2)), value: 0.8 }] : []);
    this.board.setPosition(r.fen, { lastMove: prev ? [prev.move.from, prev.move.to] : null, check: prev?.check ?? null, animate: true });
    this.board.setInteractive(r.status === 'try' ? r.color : null, r.legal);
  }

  private async onRetryMove(uci: string) {
    const r = this.retry;
    if (!r || r.status !== 'try') return;
    const rules = await this.getRules();
    rules.load(r.fen);
    const san = rules.sanLine([uci])[0] ?? uci;
    rules.play(uci);
    const status = rules.status();
    const move = r.legal.find((m) => m.uci === uci)!;
    this.board.setInteractive(null, []);
    this.board.setHeat([]);
    this.board.setPosition(rules.fen(), { lastMove: [move.from, move.to], check: status.inCheck ? rules.kingSquare() : null, animate: true });
    const w = t.review.retry;
    if (uci === r.played) return this.retryFailed(w.same);
    if (uci === r.best.uci || status.reason === 'checkmate') return this.retrySolved(w.best(san));
    // Otra jugada: se evalúa la posición resultante y se compara con la mejor
    r.status = 'checking';
    r.text = w.checking;
    r.mood = 'think';
    this.renderComment();
    let after: SideEval;
    if (status.result !== 'ongoing') after = { cp: 0, mate: null };
    else {
      const ucis = this.plies.slice(0, r.ply - 1).map((p) => p.move.uci);
      this.client ??= new EngineClient();
      const res = await this.client.analyze(this.startFen, [...ucis, uci], 400, 0);
      if (this.retry !== r) return;
      after = res.best ? flip({ cp: res.best.score, mate: res.best.mate }) : { cp: 0, mate: null };
    }
    const loss = winPercent(r.before) - winPercent(after);
    r.status = 'try';
    if (loss < RETRY_TOLERANCE) this.retrySolved(w.good(san, r.best.san));
    else this.retryFailed(w.wrong(san, fmt(Math.max(0, loss), 0)));
  }

  private retrySolved(text: string) {
    const r = this.retry!;
    r.status = 'done';
    r.title = t.review.retry.solvedTitle;
    r.text = text;
    r.mood = 'happy';
    this.renderComment();
  }

  private retryFailed(text: string) {
    const r = this.retry!;
    r.text = text;
    r.mood = 'sad';
    this.renderComment();
    // Tras un momento, la posición vuelve para otro intento
    r.timer = window.setTimeout(() => {
      if (this.retry !== r || r.status !== 'try') return;
      r.mood = 'focus';
      this.showRetryPosition();
    }, 1200);
  }

  private retryAction(action: string) {
    const r = this.retry;
    if (action === 'exit' || !r) return this.goTo(this.cursor);
    if (action === 'hint') {
      r.hint = true;
      r.text = t.review.retry.hintText;
      this.showRetryPosition();
      this.renderComment();
    } else if (action === 'solution') {
      clearTimeout(r.timer);
      r.status = 'done';
      r.title = t.review.retry.revealedTitle;
      r.text = t.review.retry.solutionText(r.best.san);
      r.mood = 'idea';
      this.showRetryPosition();
      this.board.setArrows([{ uci: r.best.uci, kind: 'best' }]);
      this.renderComment();
    } else if (action === 'next') {
      const next = this.nextRetry(r.ply, r.color);
      if (next === null) return;
      this.goTo(next);
      void this.startRetry();
    }
  }

  private stopRetry() {
    if (!this.retry) return;
    clearTimeout(this.retry.timer);
    this.retry = null;
    this.board.setInteractive(null, []);
    this.board.setHeat([]);
  }

  /** Salta al momento clave (brillante, genial, fallo, error o error grave) anterior o siguiente. */
  private goToKey(dir: 1 | -1) {
    const keys = this.reviews.flatMap((r, i) => (r && KEY_CLASSES.includes(r.cls) ? [i + 1] : []));
    const target = dir > 0 ? keys.find((p) => p > this.cursor) : [...keys].reverse().find((p) => p < this.cursor);
    if (target !== undefined) this.goTo(target);
  }

  /** Reproduce en el tablero la línea del motor desde la posición anterior a la jugada actual. */
  private async showLine() {
    const k = this.cursor;
    const best = k > 0 ? this.bests[k - 1] : null;
    if (!best) return;
    const rules = await this.getRules();
    const before = k === 1 ? this.startFen : this.plies[k - 2].fen;
    if (!rules.load(before)) return;
    const steps: LineView['steps'] = [];
    for (const uci of best.pv.slice(0, 10)) {
      const move = rules.legalMoves().find((m) => m.uci === uci);
      if (!move) break;
      rules.play(uci);
      steps.push({ fen: rules.fen(), move, check: rules.status().inCheck ? rules.kingSquare() : null });
    }
    if (!steps.length || this.cursor !== k) return;
    this.stopLine();
    const line: LineView = { ply: k, sans: best.pvSan.slice(0, steps.length), steps, index: 0, timer: 0 };
    this.line = line;
    const prev = k > 1 ? this.plies[k - 2] : null;
    this.board.setBadge(null);
    this.board.setArrows([]);
    this.board.setPosition(before, { lastMove: prev ? [prev.move.from, prev.move.to] : null, check: prev?.check ?? null, animate: true });
    const step = () => {
      if (this.line !== line) return;
      const s = line.steps[line.index++];
      this.board.setPosition(s.fen, { lastMove: [s.move.from, s.move.to], check: s.check, animate: true });
      this.renderLine();
      if (line.index < line.steps.length) line.timer = window.setTimeout(step, 900);
    };
    line.timer = window.setTimeout(step, 500);
    this.renderLine();
    this.renderComment();
  }

  private stopLine() {
    if (!this.line) return;
    clearTimeout(this.line.timer);
    this.line = null;
    this.renderLine();
  }

  private renderLine() {
    const el = this.q('#review-line-moves');
    const line = this.line;
    el.hidden = !line;
    if (!line) return;
    el.innerHTML =
      `<span class="line-label">${t.review.lineLabel}</span> ` +
      line.sans.map((san, i) => `<span class="line-move${i < line.index ? ' shown' : ''}${i === line.index - 1 ? ' current' : ''}">${san}</span>`).join(' ');
  }

  private whiteEval(i: number): WhiteEval | null {
    const e = this.evals[i];
    if (!e) return null;
    return this.turns[i] === 'white' ? e : flip(e);
  }

  private renderAnalysis() {
    const k = this.cursor;
    this.evalBar.set(this.whiteEval(k), this.orientation === 'black');
    this.graph.set(
      this.plies.map((_, i) => this.whiteEval(i + 1)),
      k - 1,
      this.reviews.flatMap((rv, i) =>
        rv && KEY_CLASSES.includes(rv.cls) ? [{ index: i, className: `cls-${rv.cls}`, label: `${this.plies[i].move.san} · ${CLASS_INFO[rv.cls].label}` }] : [],
      ),
    );
    // Distintivo con la clase en la casilla de destino y flecha con la mejor jugada si había otra mejor
    const r = k > 0 ? this.reviews[k - 1] : null;
    const best = k > 0 ? this.bests[k - 1] : null;
    if (!this.line) {
      this.board.setArrows(r && !NO_BETTER.includes(r.cls) && best ? [{ uci: best.uci, kind: 'best' }] : []);
      this.board.setBadge(r ? { sq: this.plies[k - 1].move.to, html: classIcon(r.cls, CLASS_INFO[r.cls].label) } : null);
    }
    this.renderMoves();
    this.renderSummary();
    this.renderComment();
  }

  private renderPlayers() {
    const name = (c: Color) => esc(this.headers[c === 'white' ? 'White' : 'Black'] ?? (c === 'white' ? t.common.white : t.common.black));
    const row = (c: Color) => `<span class="player-dot ${c}"></span><span class="player-name">${name(c)}</span>`;
    const top: Color = this.orientation === 'white' ? 'black' : 'white';
    this.q('#review-top').innerHTML = row(top);
    this.q('#review-bottom').innerHTML = row(top === 'white' ? 'black' : 'white') + `<span class="review-result">${esc(this.result)}</span>`;
  }

  private renderOpening() {
    const el = this.q('#review-opening');
    const o = this.book.opening;
    el.hidden = !o;
    el.innerHTML = o ? `<b>${o.eco}</b> ${esc(o.name)}` : '';
  }

  private renderMoves() {
    const blackFirst = this.turns[0] === 'black';
    let n = Number(this.startFen.split(' ')[5] ?? 1) || 1;
    const cell = (i: number) => {
      const r = this.reviews[i];
      const cls = r ? ` cls-${r.cls}` : '';
      const badge = r && LISTED.includes(r.cls) ? `<span class="move-badge" title="${CLASS_INFO[r.cls].label}">${classIcon(r.cls, CLASS_INFO[r.cls].label)}</span>` : '';
      return `<span class="move${cls}${this.cursor === i + 1 ? ' current' : ''}" data-ply="${i + 1}">${this.plies[i].move.san}${badge}</span>`;
    };
    let html = '';
    let i = 0;
    if (blackFirst && this.plies.length) {
      html += `<div class="move-row"><span class="move-num">${n}.</span><span class="move empty">…</span>${cell(0)}</div>`;
      i = 1;
      n++;
    }
    for (; i < this.plies.length; i += 2, n++) {
      html += `<div class="move-row"><span class="move-num">${n}.</span>${cell(i)}${i + 1 < this.plies.length ? cell(i + 1) : '<span class="move empty"></span>'}</div>`;
    }
    const list = this.q('#review-moves');
    list.innerHTML = html;
    // Mantener visible la jugada actual moviendo solo la lista (scrollIntoView movería la página)
    const cur = list.querySelector<HTMLElement>('.current');
    if (cur) {
      const top = cur.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      if (top < list.scrollTop || top + cur.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = top - list.clientHeight / 2;
      }
    }
  }

  private renderSummary() {
    const sides: Color[] = ['white', 'black'];
    const mine = (c: Color) => this.reviews.flatMap((r, i) => (r && this.turns[i] === c ? [i] : []));
    const of = (c: Color) => mine(c).map((i) => this.reviews[i]!);
    // Fase de cada jugada según la posición antes de hacerla
    const phasesOf = (c: Color) => mine(c).map((i) => phaseOf(i === 0 ? this.startFen : this.plies[i - 1].fen, i));
    this.q('#review-summary').innerHTML = `
      <div class="summary-grid">
        <span></span>
        ${sides.map((c) => `<span class="summary-side"><span class="player-dot ${c}"></span>${c === 'white' ? t.common.white : t.common.black}</span>`).join('')}
        <span class="summary-label">${t.review.accuracy}</span>
        ${sides
          .map((c) => {
            const s = summarize(of(c));
            return `<b class="summary-acc num">${s.moves ? fmt(s.accuracy, 1) : '–'}</b>`;
          })
          .join('')}
        <span class="summary-label">${t.review.performance}</span>
        ${sides
          .map((c) => {
            const p = performance(of(c));
            const text = !p ? '–' : `${p.range === 'below' ? '<' : p.range === 'above' ? '>' : '≈'} ${fmt(p.elo, 0)}`;
            return `<span class="summary-elo num">${text}</span>`;
          })
          .join('')}
        <p class="summary-note">${t.review.performanceNote(fmt(CALIBRATION.r, 2))}</p>
        ${PHASES.map((phase) => {
          const values = sides.map((c) => phaseAccuracy(of(c), phasesOf(c))[phase]);
          if (values.every((v) => v === null)) return '';
          return `<span class="summary-label summary-phase">${t.review.phases[phase]}</span>
            ${values.map((v) => `<span class="summary-count num">${v === null ? '–' : fmt(v, 0)}</span>`).join('')}`;
        }).join('')}
        <span class="summary-sep"></span>
        ${CLASS_ORDER.map(
          (cls) => `<span class="summary-label">${classIcon(cls)}${CLASS_INFO[cls].label}</span>
            ${sides.map((c) => `<span class="summary-count num">${summarize(of(c)).counts[cls]}</span>`).join('')}`,
        ).join('')}
      </div>`;
  }

  /** Explicación de la jugada `k` (0 = la primera) a partir de su revisión, sus hechos y las líneas del motor. */
  private storyOf(k: number, r: MoveReview) {
    const second = this.seconds[k];
    const next = this.evals[k + 1];
    return moveStory({
      cls: r.cls,
      facts: this.facts[k],
      before: this.evals[k]!,
      after: next ? flip(next) : this.evals[k]!,
      best: this.bests[k],
      second: second ? { ...second, eval: { cp: second.score, mate: second.mate } } : null,
      reply: this.bests[k + 1],
      opening: this.book.opening?.name ?? null,
      missedMate: r.missedMate,
    });
  }

  private renderComment() {
    const k = this.cursor;
    const svg = this.host.querySelector('.review-mascot .mascot');
    this.renderActions();
    if (this.retry) {
      setMood(svg, this.retry.mood);
      this.q('#review-class').textContent = this.retry.title;
      this.q('#review-comment').textContent = this.retry.text;
      return;
    }
    let mood: Mood = 'idle';
    let title = '';
    let text = '';
    if (k === 0) {
      title = this.analyzing ? t.review.analysing : t.review.start;
      text = this.analyzing
        ? t.review.walking
        : t.review.howTo;
      mood = this.analyzing ? 'think' : 'idle';
    } else {
      const ply = this.plies[k - 1];
      const r = this.reviews[k - 1];
      const after = this.whiteEval(k);
      const evalText = after ? t.review.evalAfter(formatEval(after)) : '';
      if (!r) {
        title = ply.move.san;
        text = this.analyzing ? t.review.notYet : t.review.unevaluated;
        mood = 'think';
      } else {
        title = `${classIcon(r.cls)}<span><b>${ply.move.san}</b> · ${CLASS_INFO[r.cls].label}</span>`;
        const story = this.storyOf(k - 1, r);
        text = story.text + evalText;
        mood = story.mood;
      }
    }
    setMood(svg, mood);
    this.q('#review-class').innerHTML = title.startsWith('<svg') ? title : esc(title);
    this.q('#review-comment').textContent = text;

  }

  // ------------------------------------------------------------------ Exportar

  private annotatedPgn(): string {
    const keep = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result', 'SetUp', 'FEN', 'Variant'];
    const headers: [string, string][] = keep.filter((k) => this.headers[k]).map((k) => [k, this.headers[k]]);
    if (!this.headers.Result) headers.push(['Result', this.result]);
    if (this.startFen !== START_FEN && !this.headers.FEN) headers.push(['SetUp', '1'], ['FEN', this.startFen]);
    headers.push(['Annotator', 'KnightMind (NNUE)']);
    const notes = this.plies.map((_, i) => {
      const r = this.reviews[i];
      // Se anotan las jugadas destacadas (buenas o malas), no las normales
      if (!r || !CLASS_INFO[r.cls].suffix) return undefined;
      const ev = this.whiteEval(i + 1);
      return {
        suffix: CLASS_INFO[r.cls].suffix,
        comment: `${CLASS_INFO[r.cls].label}${ev ? ` (${formatEval(ev)})` : ''}. ${this.storyOf(i, r).text}`,
      };
    });
    return writePgn({ headers, startFen: this.startFen, sans: this.plies.map((p) => p.move.san), result: this.result, notes });
  }

  private async copyAnnotated() {
    const text = this.annotatedPgn();
    const button = this.q<HTMLButtonElement>('#review-export');
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = t.review.copied;
    } catch {
      button.textContent = t.review.copyFailed;
    }
    setTimeout(() => (button.textContent = t.review.exportPgn), 1600);
  }
}
