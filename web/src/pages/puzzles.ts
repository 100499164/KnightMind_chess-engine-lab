// Página de problemas tácticos: el rival hace su jugada, el usuario busca la buena en el tablero y la
// puntuación sube o baja según la dificultad del problema. Todo en el navegador, sin motor: la solución
// viene comprobada por `chess_cli puzzles`.
import { fmt, t } from '../i18n';
import { Board, squareIndex } from '../board/board';
import { mascotSvg, setMood, type Mood } from '../brand/mascot';
import type { Rules } from '../engine/rules';
import type { Color } from '../engine/types';
import {
  DIFFICULTIES,
  THEMES,
  isCorrect,
  loadPuzzles,
  loadStats,
  pickPuzzle,
  recordResult,
  saveStats,
  solverMoves,
  type Difficulty,
  type Puzzle,
  type PuzzleStats,
  type Theme,
} from '../game/puzzles';

const REPLY_DELAY = 500;
const WRONG_DELAY = 900;

type State = 'loading' | 'opening' | 'solving' | 'wrong' | 'done';

export class PuzzlesPage {
  private built = false;
  private board!: Board;
  private rules: Rules | null = null;
  private puzzles: Puzzle[] = [];
  private stats: PuzzleStats = loadStats();
  private theme: Theme | 'all' = 'all';
  private difficulty: Difficulty = 'normal';

  private puzzle: Puzzle | null = null;
  private step = 0; // índice de la siguiente jugada de puzzle.moves
  private solver: Color = 'white';
  private state: State = 'loading';
  private failed = false; // ya contó como fallo
  private assisted = false; // usó la pista: si lo resuelve no suma
  private recorded = false;
  private delta: number | null = null;
  private timer = 0;
  private token = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly getRules: () => Promise<Rules>,
  ) {}

  async enter() {
    this.build();
    if (this.puzzle) return;
    this.rules ??= await this.getRules();
    if (!this.puzzles.length) this.puzzles = await loadPuzzles();
    this.next();
  }

  leave() {
    clearTimeout(this.timer);
    this.token++;
  }

  // ------------------------------------------------------------------ Plantilla

  private build() {
    if (this.built) return;
    this.built = true;
    const w = t.puzzles;
    this.host.innerHTML = `
      <div class="puzzles">
        <header class="page-head container puzzles-head">
          <span class="eyebrow">${w.eyebrow}</span>
          <h1 class="page-title display">${w.title}</h1>
          <p class="section-lead">${w.lead}</p>
        </header>
        <div class="play-layout puzzle-layout">
          <div class="play-main puzzle-main">
            <div class="player puzzle-turn" id="puzzle-turn"></div>
            <div class="board-frame"><div id="puzzle-board"></div></div>
            <div class="board-controls puzzle-filters">
              <label class="puzzle-filter">
                <span>${w.theme}</span>
                <select id="puzzle-theme">
                  <option value="all">${w.themes.all}</option>
                  ${THEMES.map((th) => `<option value="${th}">${w.themes[th]}</option>`).join('')}
                </select>
              </label>
              <div class="segmented" role="radiogroup" aria-label="${w.difficulty}">
                ${DIFFICULTIES.map(
                  (d) => `<button type="button" class="seg${d === 'normal' ? ' active' : ''}" data-difficulty="${d}" role="radio" aria-checked="${d === 'normal'}">${w.difficulties[d]}</button>`,
                ).join('')}
              </div>
            </div>
          </div>
          <aside class="side">
            <section class="panel puzzle-stats" aria-label="${w.statsLabel}">
              <div class="puzzle-rating">
                <span class="puzzle-stat-label">${w.rating}</span>
                <b class="num" id="puzzle-rating"></b>
                <span class="puzzle-delta num" id="puzzle-delta"></span>
              </div>
              <div><span class="puzzle-stat-label">${w.streak}</span><b class="num" id="puzzle-streak"></b></div>
              <div><span class="puzzle-stat-label">${w.bestStreak}</span><b class="num" id="puzzle-best"></b></div>
            </section>
            <section class="panel review-coach puzzle-coach" aria-live="polite">
              <div class="review-mascot">${mascotSvg({ mood: 'focus', className: 'alive' })}</div>
              <div class="review-bubble">
                <p class="review-class" id="puzzle-title"></p>
                <p class="review-comment" id="puzzle-text"></p>
                <div class="coach-actions">
                  <button type="button" class="btn small" id="puzzle-hint">${w.hint}</button>
                  <button type="button" class="btn small" id="puzzle-solution">${w.solution}</button>
                  <button type="button" class="btn small" id="puzzle-retry" hidden>${w.retry}</button>
                  <button type="button" class="btn small primary" id="puzzle-next" hidden>${w.next}</button>
                </div>
              </div>
            </section>
            <section class="panel puzzle-info">
              <p id="puzzle-info"></p>
              <p class="puzzle-note">${w.note}</p>
            </section>
          </aside>
        </div>
      </div>`;
    this.board = new Board(this.q('#puzzle-board'), { onMove: (uci) => void this.onMove(uci) });
    this.q('#puzzle-hint').addEventListener('click', () => this.hint());
    this.q('#puzzle-solution').addEventListener('click', () => void this.showSolution());
    this.q('#puzzle-retry').addEventListener('click', () => this.start(this.puzzle!, true));
    this.q('#puzzle-next').addEventListener('click', () => this.next());
    this.q<HTMLSelectElement>('#puzzle-theme').addEventListener('change', (e) => {
      this.theme = (e.target as HTMLSelectElement).value as Theme | 'all';
      this.next();
    });
    this.host.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((b) =>
      b.addEventListener('click', () => {
        this.host.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((o) => {
          o.classList.toggle('active', o === b);
          o.setAttribute('aria-checked', String(o === b));
        });
        this.difficulty = b.dataset.difficulty as Difficulty;
        this.next();
      }),
    );
    this.renderStats();
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.host.querySelector<T>(sel)!;
  }

  // ------------------------------------------------------------------ Flujo

  private next() {
    const p = pickPuzzle(this.puzzles, this.stats, this.theme, this.difficulty, this.puzzle?.id ?? null);
    if (p) this.start(p, false);
  }

  /** Pone el problema en el tablero y, tras un momento, hace la jugada del rival. */
  private start(p: Puzzle, again: boolean) {
    clearTimeout(this.timer);
    const token = ++this.token;
    const rules = this.rules!;
    this.puzzle = p;
    this.step = 0;
    this.state = 'opening';
    if (!again) {
      this.failed = false;
      this.assisted = false;
      this.recorded = false;
      this.delta = null;
    }
    rules.load(p.fen);
    // Resuelve el bando que no hace la primera jugada
    this.solver = p.fen.split(' ')[1] === 'w' ? 'black' : 'white';
    this.board.setOrientation(this.solver);
    this.board.setArrows([]);
    this.board.setHeat([]);
    this.board.setInteractive(null, []);
    this.board.setPosition(p.fen, { lastMove: null, check: null, animate: false });
    this.say(t.puzzles.watch, '', 'think');
    this.renderTurn();
    this.renderInfo();
    this.timer = window.setTimeout(() => {
      if (token !== this.token) return;
      this.playStep();
      this.state = 'solving';
      this.board.setInteractive(this.solver, rules.legalMoves());
      this.prompt();
    }, 700);
  }

  /** Hace en el tablero la jugada `step` de la solución y avanza. */
  private playStep() {
    const rules = this.rules!;
    const uci = this.puzzle!.moves[this.step];
    const move = rules.legalMoves().find((m) => m.uci === uci);
    rules.play(uci);
    this.step++;
    this.board.setPosition(rules.fen(), {
      lastMove: move ? [move.from, move.to] : null,
      check: rules.status().inCheck ? rules.kingSquare() : null,
      animate: true,
    });
  }

  private async onMove(uci: string) {
    const p = this.puzzle;
    if (!p || this.state !== 'solving') return;
    const rules = this.rules!;
    const token = this.token;
    const move = rules.legalMoves().find((m) => m.uci === uci)!;
    const san = rules.sanLine([uci])[0] ?? uci;
    rules.play(uci);
    const status = rules.status();
    const mate = status.reason === 'checkmate';
    this.board.setHeat([]);
    this.board.setInteractive(null, []);
    this.board.setPosition(rules.fen(), { lastMove: [move.from, move.to], check: status.inCheck ? rules.kingSquare() : null, animate: true });

    if (!isCorrect(p, this.step, uci, mate)) {
      // Fallo: cuenta una vez y la jugada se deshace para seguir intentándolo
      this.state = 'wrong';
      this.record(false);
      this.say(t.puzzles.wrongTitle, t.puzzles.wrong(san), 'sad');
      this.timer = window.setTimeout(() => {
        if (token !== this.token) return;
        rules.undo();
        const prev = p.moves[this.step - 1];
        const prevMove = prev ? { from: squareIndex(prev.slice(0, 2)), to: squareIndex(prev.slice(2, 4)) } : null;
        this.board.setPosition(rules.fen(), {
          lastMove: prevMove ? [prevMove.from, prevMove.to] : null,
          check: rules.status().inCheck ? rules.kingSquare() : null,
          animate: true,
        });
        this.state = 'solving';
        this.board.setInteractive(this.solver, rules.legalMoves());
        this.prompt(true);
      }, WRONG_DELAY);
      return;
    }

    this.step++;
    if (mate || this.step >= p.moves.length) return this.finish(true, san);
    // Correcta pero no la última: responde el rival
    this.say(t.puzzles.goodTitle, t.puzzles.keepGoing(san), 'happy');
    this.timer = window.setTimeout(() => {
      if (token !== this.token) return;
      this.playStep();
      this.board.setInteractive(this.solver, rules.legalMoves());
      this.prompt();
    }, REPLY_DELAY);
  }

  private finish(solved: boolean, san = '') {
    this.state = 'done';
    this.board.setInteractive(null, []);
    if (solved) this.record(true);
    const w = t.puzzles;
    if (!solved) this.say(w.solutionTitle, w.solutionText, 'idea');
    else if (this.failed) this.say(w.solvedLateTitle, w.solvedLate(san), 'smug');
    else if (this.assisted) this.say(w.solvedTitle, w.solvedAssisted(san), 'happy');
    else this.say(w.solvedTitle, w.solved(san), 'wow');
    this.renderInfo();
  }

  /** Apunta el resultado la primera vez: un fallo ya cuenta aunque luego se resuelva. */
  private record(solved: boolean) {
    const p = this.puzzle!;
    if (this.recorded) return;
    if (!solved) this.failed = true;
    // Con pista no suma ni rompe la racha
    if (solved && this.assisted) {
      this.recorded = true;
      return;
    }
    this.recorded = true;
    const res = recordResult(this.stats, p, solved);
    this.stats = res.stats;
    this.delta = res.delta;
    saveStats(this.stats);
    this.renderStats();
  }

  private hint() {
    const p = this.puzzle;
    if (!p || this.state !== 'solving') return;
    this.assisted = true;
    this.board.setHeat([{ sq: squareIndex(p.moves[this.step].slice(0, 2)), value: 0.8 }]);
    this.say(t.puzzles.yourMove(this.sideName()), t.puzzles.hintText, 'idea');
  }

  /** Enseña la solución jugándola en el tablero (cuenta como fallo). */
  private async showSolution() {
    const p = this.puzzle;
    if (!p || this.state === 'done' || this.state === 'loading') return;
    clearTimeout(this.timer);
    const token = ++this.token;
    this.record(false);
    this.state = 'done';
    this.board.setInteractive(null, []);
    this.board.setHeat([]);
    // Si quedó una jugada equivocada en el tablero, se deshace
    const rules = this.rules!;
    rules.load(p.fen);
    for (let i = 0; i < this.step; i++) rules.play(p.moves[i]);
    this.board.setPosition(rules.fen(), { animate: false });
    this.finish(false);
    while (this.step < p.moves.length) {
      await new Promise((r) => (this.timer = window.setTimeout(r, 650)));
      if (token !== this.token) return;
      this.playStep();
    }
  }

  // ------------------------------------------------------------------ Pintado

  private sideName() {
    return this.solver === 'white' ? t.common.white : t.common.black;
  }

  private prompt(again = false) {
    const p = this.puzzle!;
    const left = Math.ceil((p.moves.length - this.step) / 2);
    const goal = p.themes.includes('mate') ? t.puzzles.goalMate(solverMoves(p)) : t.puzzles.goalWin;
    this.say(t.puzzles.yourMove(this.sideName()), again ? t.puzzles.tryAgain : `${goal} ${t.puzzles.movesLeft(left)}`, 'focus');
  }

  private say(title: string, text: string, mood: Mood) {
    setMood(this.host.querySelector('.puzzle-coach .mascot'), mood);
    this.q('#puzzle-title').textContent = title;
    this.q('#puzzle-text').textContent = text;
    const done = this.state === 'done';
    this.q('#puzzle-hint').hidden = done;
    this.q('#puzzle-solution').hidden = done;
    this.q('#puzzle-retry').hidden = !done;
    this.q('#puzzle-next').hidden = !done;
  }

  private renderTurn() {
    this.q('#puzzle-turn').innerHTML = `<span class="player-dot ${this.solver}"></span><span class="player-name">${t.puzzles.solveAs(this.sideName())}</span>`;
  }

  private renderStats() {
    this.q('#puzzle-rating').textContent = fmt(this.stats.rating, 0);
    this.q('#puzzle-streak').textContent = fmt(this.stats.streak, 0);
    this.q('#puzzle-best').textContent = fmt(this.stats.bestStreak, 0);
    const d = this.q('#puzzle-delta');
    d.textContent = this.delta === null ? '' : `${this.delta >= 0 ? '+' : '−'}${fmt(Math.abs(this.delta), 0)}`;
    d.className = `puzzle-delta num${this.delta === null ? '' : this.delta >= 0 ? ' up' : ' down'}`;
  }

  private renderInfo() {
    const p = this.puzzle!;
    const w = t.puzzles;
    // La dificultad y los temas se ven al terminar, para no dar pistas
    this.q('#puzzle-info').innerHTML =
      this.state === 'done'
        ? `<b>${w.puzzleN(p.id)}</b> · ${w.puzzleRating(fmt(p.rating, 0))}<br>${p.themes.map((th) => `<span class="theme-tag">${w.themes[th]}</span>`).join(' ')}`
        : `<b>${w.puzzleN(p.id)}</b> · ${w.hidden}`;
  }
}
