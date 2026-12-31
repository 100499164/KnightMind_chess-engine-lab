// Controlador de la partida: turnos humano/motor, reloj, pistas, historial y paneles.
import { t } from './i18n';
import { Board } from './board/board';
import { CancelledError, EngineClient } from './engine/client';
import { metaFor } from './engine/meta';
import { Rules, START_FEN } from './engine/rules';
import type { Color, EngineDescriptor, GameStatus, SearchInfo } from './engine/types';
import { ChessClock, engineBudget, formatClock } from './game/clock';
import { describePosition, localSan, pieceAt } from './game/notation';
import { DEFAULT_SETTINGS, clockOf, type GameSettings } from './game/settings';
import { BlindView } from './pages/blind';
import { setMood } from './brand/mascot';
import { EvalBar, EvalGraph, formatEval, formatNumber, type WhiteEval } from './ui/analysis';
import { clearSavedGame, saveGame, type SavedGame } from './game/saved-game';
import { scrollListTo } from './ui/scroll';
import { Coach } from './ui/coach';
import { playSound } from './ui/sound';

export type PlayerConfig = { kind: 'human' } | { kind: 'engine'; engine: string; movetimeMs: number };

export interface GameConfig {
  white: PlayerConfig;
  black: PlayerConfig;
  startFen: string;
  settings: GameSettings;
  /** Objetivo de una posición de entrenamiento. */
  goal?: { title: string; text: string };
  /** Partida a ciegas: sin tablero ni historial hasta el final. */
  blind?: boolean;
  variant?: 'chess960';
}

interface PlyRecord {
  uci: string;
  san: string;
  fen: string;          // posición tras la jugada
  from: number;
  to: number;
  check: number | null; // casilla del rey en jaque tras la jugada
  eval: WhiteEval | null;
}

type EndStatus = Omit<GameStatus, 'reason'> & { reason: GameStatus['reason'] | 'timeout' | 'resign' };

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

const HINT_ENGINE = 'nnue';
const HINT_MOVETIME_MS = 800;

const REASON_TEXT = t.play.reasons;

/** ¿Puede este bando dar mate con lo que le queda? (rey solo o rey y una pieza menor: no). */
function canMate(fen: string, color: Color): boolean {
  const pieces = fen.split(' ')[0].split('').filter((ch) => /[pnbrq]/i.test(ch) && (color === 'white') === (ch === ch.toUpperCase()));
  if (pieces.length === 0) return false;
  return !(pieces.length === 1 && /[nb]/i.test(pieces[0]));
}

export class App {
  private readonly board: Board;
  private readonly evalBar: EvalBar;
  private readonly graph: EvalGraph;
  private readonly client = new EngineClient();
  private readonly engines: EngineDescriptor[];

  private config: GameConfig = {
    white: { kind: 'human' },
    black: { kind: 'engine', engine: 'alphabeta', movetimeMs: 1000 },
    startFen: START_FEN,
    settings: DEFAULT_SETTINGS,
  };
  private startFen = START_FEN;
  private startCheck: number | null = null;
  private history: PlyRecord[] = [];
  private viewPly = 0;               // nº de jugadas mostradas (history.length = en directo)
  private paused = false;
  private thinking: Color | null = null;
  private searchToken = 0;
  private lastInfo: { info: SearchInfo; color: Color; engine: string } | null = null;
  private status: EndStatus | null = null;
  private forcedEnd: EndStatus | null = null; // fin por tiempo o por abandono
  private stopped = false; // motor contra motor detenido a mano: sin resultado
  private away = false; // la vista de juego está oculta (el usuario está en otra página)
  private keep = false; // se guarda para recuperarla al recargar (la partida de fondo inicial, no)
  private endConfirm: ReturnType<typeof setTimeout> | null = null; // abandonar pide un segundo clic
  private clock: ChessClock | null = null;
  private hintsLeft = 0;
  private hint: string | null = null;
  private hintPending = false;
  private blindView: BlindView | null = null;
  private readonly coach: Coach;

  constructor(private readonly rules: Rules) {
    this.engines = rules.engines();
    this.board = new Board($('#board'), { onMove: (uci) => this.onHumanMove(uci) });
    this.evalBar = new EvalBar($('#evalbar'));
    this.graph = new EvalGraph($('#graph'), (ply) => this.goTo(ply + 1));
    this.coach = new Coach($('#coach'));
    this.bindControls();
  }

  engineList(): EngineDescriptor[] {
    return this.engines;
  }

  engineName(id: string): string {
    return this.engines.find((e) => e.id === id)?.name ?? id;
  }

  // ------------------------------------------------------------------ Partida

  /**
   * Empieza una partida; con `saved`, reconstruye una partida guardada y sigue desde donde quedó.
   * `keep = false` para la partida de fondo que se monta detrás del diálogo: esa no se guarda.
   */
  newGame(config: GameConfig, saved?: SavedGame, keep = true): boolean {
    this.cancelSearch();
    this.keep = keep;
    if (!this.rules.load(config.startFen)) return false;
    this.config = config;
    this.startFen = this.rules.fen();
    this.startCheck = this.rules.status().inCheck ? this.rules.kingSquare() : null;
    this.history = [];
    this.viewPly = 0;
    this.paused = false;
    this.lastInfo = null;
    this.forcedEnd = null;
    this.stopped = false;
    this.clearEndConfirm();
    this.hint = null;
    this.hintsLeft = this.isEngineVsEngine ? 0 : config.settings.hints;
    this.client.newGame();

    this.clock?.dispose();
    const clock = clockOf(config.settings);
    this.clock = clock ? new ChessClock(clock, () => this.renderClocks(), (c) => this.onFlag(c)) : null;
    if (saved) {
      for (let i = 0; i < saved.moves.length; i++) if (!this.record(saved.moves[i], saved.evals[i])) return false;
      this.viewPly = this.history.length;
      this.hintsLeft = saved.hintsLeft;
      if (saved.clock) this.clock?.setTimes(saved.clock);
    }

    this.applyAids();
    this.setBlind(!!config.blind);
    // Orientación: el humano abajo; en motor vs motor, blancas abajo
    const humanColor = config.white.kind === 'human' ? 'white' : config.black.kind === 'human' ? 'black' : 'white';
    this.board.setOrientation(humanColor);
    this.board.setArrows([]);
    $('#gameover').classList.remove('show');
    this.renderGoal();
    this.renderAll(false);
    const engineOf = (p: PlayerConfig) => (p.kind === 'engine' ? this.engineName(p.engine) : '');
    if (this.isEngineVsEngine) this.coach.start('eve', { white: engineOf(config.white), black: engineOf(config.black) });
    else
      this.coach.start('hve', {
        human: humanColor,
        rival: engineOf(config.white.kind === 'engine' ? config.white : config.black),
        training: !!config.goal,
      });
    this.advance();
    return true;
  }

  private get settings(): GameSettings {
    return this.config.settings;
  }

  private player(color: Color): PlayerConfig {
    return color === 'white' ? this.config.white : this.config.black;
  }

  private get isEngineVsEngine() {
    return this.config.white.kind === 'engine' && this.config.black.kind === 'engine';
  }

  private get live() {
    return this.viewPly === this.history.length;
  }

  private get humanToMove(): boolean {
    const s = this.status;
    return !!s && s.result === 'ongoing' && this.player(s.turn).kind === 'human';
  }

  /** Decide qué pasa a continuación y guarda la partida (o la borra si ha terminado). */
  private advance() {
    this.step();
    this.persist();
  }

  /**
   * Guarda la partida en curso para recuperarla al recargar. Las partidas a ciegas no se guardan:
   * su vista lleva la cuenta de intentos y anuncios, y reconstruirla a medias confundiría.
   */
  private persist() {
    if (!this.keep) return;
    if (this.status?.result !== 'ongoing' || this.stopped || this.config.blind) {
      clearSavedGame();
      return;
    }
    saveGame({
      v: 1,
      config: this.config,
      moves: this.history.map((h) => h.uci),
      evals: this.history.map((h) => h.eval),
      clock: this.clock ? { white: this.clock.timeLeft('white'), black: this.clock.timeLeft('black') } : null,
      hintsLeft: this.hintsLeft,
    });
  }

  /** Fin de partida, turno del motor o del humano. */
  private step() {
    this.status = this.forcedEnd ?? this.rules.status();
    if (this.status.result !== 'ongoing') {
      this.clock?.pause();
      this.revealBoard();
      this.renderAll(true);
      this.showGameOver(this.status);
      return;
    }
    if (this.stopped) {
      this.clock?.pause();
      this.renderAll(true);
      return;
    }
    const turn = this.status.turn;
    if (this.clock && !this.paused && this.clock.active !== turn) this.clock.start(turn);
    this.renderAll(true);
    const p = this.player(turn);
    if (p.kind === 'engine' && !this.paused) void this.think(turn, p.engine, p.movetimeMs);
  }

  private async think(color: Color, engine: string, movetimeMs: number) {
    const token = ++this.searchToken;
    this.thinking = color;
    this.renderPlayers();
    this.renderBlind();
    this.coach.thinking(this.engineName(engine));
    const meta = metaFor(engine);
    const minDelay = this.clock ? 0 : this.isEngineVsEngine ? 250 : 400;
    const started = performance.now();
    let latest: SearchInfo | null = null;
    const budget = this.clock ? engineBudget(this.clock.timeLeft(color), this.clock.setting.incMs) : movetimeMs;

    try {
      const result = await this.client.search({
        startFen: this.startFen,
        moves: this.history.map((h) => h.uci),
        engine,
        movetimeMs: meta.usesTime ? budget : 0,
        onInfo: (info) => {
          if (token !== this.searchToken) return;
          latest = info;
          this.lastInfo = { info, color, engine };
          this.renderAnalysis();
        },
      });
      const elapsed = performance.now() - started;
      if (elapsed < minDelay) await delay(minDelay - elapsed);
      if (token !== this.searchToken) return;
      this.thinking = null;
      // Los motores triviales no evalúan posiciones: su puntuación no se muestra ni se grafica
      this.applyMove(result.best, latest && meta.usesTime ? this.toWhiteEval(latest, color) : null);
    } catch (e) {
      if (e instanceof CancelledError) return;
      console.error(e);
      this.thinking = null;
      this.renderPlayers();
    }
  }

  private cancelSearch() {
    this.searchToken++;
    this.thinking = null;
    this.hintPending = false;
    this.client.cancel();
  }

  private toWhiteEval(info: SearchInfo, color: Color): WhiteEval {
    const sign = color === 'white' ? 1 : -1;
    return { cp: info.score * sign, mate: info.mate === null ? null : info.mate * sign };
  }

  private onHumanMove(uci: string) {
    if (!this.live || !this.humanToMove) return;
    if (this.hintPending) this.cancelSearch();
    this.applyMove(uci, null);
  }

  /** Juega `uci` en las reglas y lo apunta en el historial; null si no es legal. */
  private record(uci: string, ev: WhiteEval | null) {
    const legal = this.rules.legalMoves().find((m) => m.uci === uci);
    const san = legal ? this.rules.play(uci) : null;
    if (!legal || san === null) return null;
    const status = this.rules.status();
    this.history.push({
      uci,
      san,
      fen: this.rules.fen(),
      from: legal.from,
      to: legal.to,
      check: status.inCheck ? this.rules.kingSquare() : null,
      eval: ev,
    });
    return { legal, status };
  }

  private applyMove(uci: string, ev: WhiteEval | null) {
    const mover = this.rules.status().turn;
    const played = this.record(uci, ev);
    if (!played) return;
    const { legal, status } = played;
    const san = this.history[this.history.length - 1].san;
    this.hint = null;
    const moverPlayer = this.player(mover);
    if (moverPlayer.kind === 'engine') {
      this.blindView?.announce(san);
      if (status.result === 'ongoing') this.coach.engineMoved(this.engineName(moverPlayer.engine), san, ev?.cp ?? null, ev?.mate ?? null);
    }
    if (status.result === 'ongoing') this.clock?.moved(mover);
    // Si el usuario estaba revisando jugadas anteriores, no le movemos la vista
    if (this.viewPly === this.history.length - 1) this.viewPly = this.history.length;

    if (status.result !== 'ongoing') playSound('end');
    else if (status.inCheck) playSound('check');
    else if (legal.castle) playSound('castle');
    else if (legal.capture) playSound('capture');
    else playSound('move');

    this.advance();
  }

  private onFlag(color: Color) {
    if (this.status?.result !== 'ongoing') return;
    this.cancelSearch();
    // Si al rival no le queda material para dar mate, la caída de bandera es tablas
    const fen = this.history.length ? this.history[this.history.length - 1].fen : this.startFen;
    const winner = other(color);
    this.forcedEnd = {
      result: canMate(fen, winner) ? winner : 'draw',
      reason: 'timeout',
      turn: color,
      inCheck: false,
    };
    playSound('end');
    this.advance();
  }

  /** Al salir de Jugar la partida se congela: ni el reloj ni los motores siguen en otra página. */
  leave() {
    if (this.away) return;
    this.away = true;
    if (this.status?.result !== 'ongoing' || this.stopped) return;
    this.cancelSearch();
    this.clock?.pause();
    // Motor contra motor vuelve en pausa, para que la partida no avance sin que la veas
    if (this.isEngineVsEngine && !this.paused) {
      this.paused = true;
      this.coach.paused(true);
    }
    this.persist();
  }

  /** De vuelta en Jugar: el reloj y el motor siguen donde se quedaron. */
  enter() {
    if (!this.away) return;
    this.away = false;
    if (this.status?.result === 'ongoing' && !this.stopped) this.advance();
  }

  /**
   * Terminar la partida. Contra un motor el humano abandona (pide confirmación con un segundo clic);
   * en motor contra motor la partida se detiene sin resultado.
   */
  endGame() {
    if (this.status?.result !== 'ongoing' || this.stopped) return;
    if (!this.isEngineVsEngine && !this.endConfirm) {
      this.endConfirm = setTimeout(() => this.clearEndConfirm(true), 3000);
      this.renderControls();
      return;
    }
    this.clearEndConfirm();
    this.cancelSearch();
    playSound('end');
    if (this.isEngineVsEngine) {
      this.stopped = true;
      this.paused = false;
      // Nada debe parecer vivo: ni la última búsqueda en el panel de análisis ni la narración de la jugada
      this.lastInfo = null;
      this.coach.stopped();
      this.advance();
      this.showStopped();
      return;
    }
    const human: Color = this.config.white.kind === 'human' ? 'white' : 'black';
    this.forcedEnd = { result: other(human), reason: 'resign', turn: this.status.turn, inCheck: false };
    this.advance();
  }

  private clearEndConfirm(render = false) {
    if (this.endConfirm) clearTimeout(this.endConfirm);
    this.endConfirm = null;
    if (render) this.renderControls();
  }

  /** Deshacer: en humano vs motor vuelve al último turno del humano. */
  takeback() {
    if (this.history.length === 0 || !this.settings.allowUndo || this.forcedEnd || this.stopped) return;
    this.cancelSearch();
    const pop = () => {
      this.rules.undo();
      this.history.pop();
    };
    pop();
    if (!this.isEngineVsEngine) {
      while (this.history.length > 0 && this.player(this.rules.status().turn).kind === 'engine') pop();
    } else {
      this.paused = true;
      this.clock?.pause();
    }
    this.viewPly = this.history.length;
    this.lastInfo = null;
    this.hint = null;
    this.board.setArrows([]);
    $('#gameover').classList.remove('show');
    this.coach.undo();
    this.advance();
  }

  togglePause() {
    if (!this.isEngineVsEngine || this.status?.result !== 'ongoing' || this.stopped) return;
    this.paused = !this.paused;
    this.coach.paused(this.paused);
    if (this.paused) {
      this.cancelSearch();
      this.clock?.pause();
    }
    this.advance();
  }

  /** Pista: una búsqueda corta del motor más fuerte, mostrada como flecha azul. */
  async showHint() {
    if (!this.humanToMove || !this.live || this.hintPending || this.hintsLeft === 0) return;
    this.hintPending = true;
    if (this.hintsLeft > 0) this.hintsLeft--;
    this.renderControls();
    const token = this.searchToken;
    try {
      const res = await this.client.search({
        startFen: this.startFen,
        moves: this.history.map((h) => h.uci),
        engine: HINT_ENGINE,
        movetimeMs: HINT_MOVETIME_MS,
      });
      if (token !== this.searchToken || !this.humanToMove) return;
      if (this.blindView) this.blindView.note(`${t.play.hint}: ${localSan(res.san, this.settings.blind.notation)}`);
      else this.hint = res.best;
      this.coach.hint(this.blindView ? null : res.san);
      this.renderAnalysis();
    } catch (e) {
      if (!(e instanceof CancelledError)) console.error(e);
    } finally {
      this.hintPending = false;
      this.renderControls();
    }
  }

  // ------------------------------------------------------------------ A ciegas

  private setBlind(on: boolean) {
    const root = $('#blind');
    $('.play-layout').classList.toggle('blind', on);
    root.hidden = !on;
    this.blindView = on
      ? new BlindView(root, this.settings.blind, {
          onMove: (uci) => this.onHumanMove(uci),
          onQuery: (sq) => this.querySquare(sq),
        })
      : null;
  }

  /** Al terminar la partida a ciegas se enseña el tablero con toda la partida. */
  private revealBoard() {
    if (!this.blindView) return;
    $('.play-layout').classList.remove('blind');
    $('#blind').hidden = true;
  }

  private querySquare(sq: string): string | null {
    if (this.hintsLeft === 0) return null;
    if (this.hintsLeft > 0) this.hintsLeft--;
    const piece = pieceAt(this.rules.fen(), sq);
    this.renderAll(false);
    return piece ? t.play.squareHas(sq, piece) : t.play.squareEmpty(sq);
  }

  private renderBlind() {
    const view = this.blindView;
    if (!view || !$('.play-layout').classList.contains('blind')) return;
    const n = this.history.length;
    const last = n ? this.history[n - 1] : null;
    const blackFirst = this.startFen.split(' ')[1] === 'b';
    const fullmove = Number(this.startFen.split(' ')[5] ?? 1);
    const mover: Color | null = last ? ((n - 1) % 2 === 0) === !blackFirst ? 'white' : 'black' : null;
    const moverPlayer = mover ? this.player(mover) : null;
    view.update({
      last: last && mover && moverPlayer
        ? {
            san: last.san,
            mover,
            human: moverPlayer.kind === 'human',
            who: moverPlayer.kind === 'human' ? t.common.you : this.engineName(moverPlayer.engine),
          }
        : null,
      moveNumber: fullmove + Math.floor((n - 1 + (blackFirst ? 1 : 0)) / 2),
      humanToMove: this.humanToMove,
      thinking: this.thinking ? this.engineName((this.player(this.thinking) as { engine: string }).engine) : null,
      legal: this.humanToMove ? this.rules.legalMoves() : [],
      intro: this.startFen !== START_FEN ? describePosition(this.startFen, this.settings.blind.notation) : null,
      hintsLeft: this.hintsLeft,
    });
  }

  // ------------------------------------------------------------------ Navegación

  goTo(ply: number) {
    this.viewPly = Math.max(0, Math.min(ply, this.history.length));
    this.renderAll(true);
  }

  // ------------------------------------------------------------------ Renderizado

  private applyAids() {
    const a = this.settings.aids;
    this.board.setDisplay({ legalDots: a.legalDots, lastMove: a.lastMove, coords: a.coords });
    $('#evalbar').style.visibility = a.evalBar ? '' : 'hidden';
    $('#analysis-panel').hidden = !a.analysis;
    const graphTab = $('[data-tab="graph"]');
    graphTab.hidden = !a.graph;
    if (!a.graph && graphTab.classList.contains('active')) $<HTMLElement>('[data-tab="moves"]').click();
  }

  private renderAll(animate: boolean) {
    this.renderBoard(animate);
    this.renderPlayers();
    this.renderMoves();
    this.renderAnalysis();
    this.renderControls();
    this.renderEngineInfo();
    this.renderBlind();
  }

  private renderGoal() {
    const g = this.config.goal;
    $('#goal-panel').hidden = !g;
    if (g) $('#goal').innerHTML = `<b class="display">${g.title}</b><p>${g.text}</p>`;
  }

  private renderEngineInfo() {
    const ids = [this.config.white, this.config.black]
      .filter((p): p is Extract<PlayerConfig, { kind: 'engine' }> => p.kind === 'engine')
      .map((p) => p.engine)
      .filter((id, i, all) => all.indexOf(id) === i);
    $('#engine-info').innerHTML = ids
      .map((id) => {
        const e = this.engines.find((x) => x.id === id);
        const m = metaFor(id);
        return `<div class="engine-info-item" style="--engine-accent:${m.accent}">
            <span class="engine-family">${m.family}</span>
            <b>${e?.name ?? id}</b>
            <p>${e?.description ?? ''}</p>
            <a href="#/motores/${id}">${t.common.readMore} →</a>
          </div>`;
      })
      .join('');
  }

  private renderBoard(animate: boolean) {
    const rec = this.viewPly > 0 ? this.history[this.viewPly - 1] : null;
    this.board.setPosition(rec ? rec.fen : this.startFen, {
      lastMove: rec ? [rec.from, rec.to] : null,
      check: rec ? rec.check : this.startCheck,
      animate,
    });
    const interactive = this.live && this.humanToMove;
    this.board.setInteractive(interactive ? this.status!.turn : null, interactive ? this.rules.legalMoves() : []);
  }

  private renderPlayers() {
    const bottom = this.board.getOrientation();
    for (const [slot, color] of [['bottom', bottom], ['top', other(bottom)]] as const) {
      const el = $(`#player-${slot}`);
      const p = this.player(color);
      const name = p.kind === 'human' ? t.common.you : this.engineName(p.engine);
      const family = p.kind === 'human' ? t.common.human : metaFor(p.engine).family;
      const accent = p.kind === 'human' ? 'var(--accent)' : metaFor(p.engine).accent;
      const turn = this.status?.result === 'ongoing' && this.status.turn === color;
      el.style.setProperty('--player-accent', accent);
      el.classList.toggle('to-move', !!turn);
      el.innerHTML = `
        <span class="player-dot ${color}"></span>
        <span class="player-name">${name}</span>
        <span class="player-family">${family}</span>
        <span class="player-material">${this.materialText(color)}</span>
        <span class="player-right">
          ${this.thinking === color ? `<span class="thinking" role="img" aria-label="${t.play.thinking}"><i></i><i></i><i></i></span>` : ''}
          ${this.clock ? `<span class="clock num" data-clock="${color}"></span>` : ''}
        </span>`;
    }
    this.renderClocks();
  }

  private renderClocks() {
    if (!this.clock) return;
    for (const color of ['white', 'black'] as const) {
      const el = document.querySelector<HTMLElement>(`[data-clock="${color}"]`);
      if (!el) continue;
      const ms = this.clock.timeLeft(color);
      el.textContent = formatClock(ms);
      el.classList.toggle('running', this.clock.active === color);
      el.classList.toggle('low', ms < 10_000);
    }
  }

  private materialText(color: Color): string {
    const fen = this.viewPly > 0 ? this.history[this.viewPly - 1].fen : this.startFen;
    const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    let diff = 0;
    for (const ch of fen.split(' ')[0]) {
      const v = values[ch.toLowerCase()];
      if (!v) continue;
      diff += ch === ch.toUpperCase() ? v : -v;
    }
    const mine = color === 'white' ? diff : -diff;
    return mine > 0 ? `+${mine}` : '';
  }

  private renderMoves() {
    const list = $('#moves');
    let html = '';
    const blackFirst = this.startFen.split(' ')[1] === 'b';
    const fullmove = Number(this.startFen.split(' ')[5] ?? 1);
    let i = 0;
    let n = fullmove;
    if (blackFirst && this.history.length) {
      html += `<div class="move-row"><span class="move-num">${n}.</span><span class="move empty">…</span>${this.moveCell(0)}</div>`;
      i = 1;
      n++;
    }
    for (; i < this.history.length; i += 2, n++) {
      html += `<div class="move-row"><span class="move-num">${n}.</span>${this.moveCell(i)}${
        i + 1 < this.history.length ? this.moveCell(i + 1) : '<span class="move empty"></span>'
      }</div>`;
    }
    list.innerHTML = html || `<p class="analysis-empty">${t.play.noMoves}</p>`;
    scrollListTo(list, list.querySelector<HTMLElement>('.move.current'));
  }

  private moveCell(i: number): string {
    const current = i === this.viewPly - 1 ? ' current' : '';
    return `<span class="move${current}" data-ply="${i + 1}">${this.history[i].san}</span>`;
  }

  private renderAnalysis() {
    const aids = this.settings.aids;
    const viewingLive = this.live;
    const li = this.lastInfo;
    const flipped = this.board.getOrientation() === 'black';

    // Evaluación mostrada: la de la jugada que se está viendo, o la búsqueda en curso
    let shown: WhiteEval | null = null;
    const evaluates = !!li && metaFor(li.engine).usesTime;
    if (viewingLive && li && evaluates) shown = this.toWhiteEval(li.info, li.color);
    else for (let i = this.viewPly - 1; i >= 0 && !shown; i--) shown = this.history[i].eval;
    this.evalBar.set(shown, flipped);
    this.graph.set(
      this.history.map((h) => h.eval),
      this.viewPly - 1,
    );

    const arrows: { uci: string; kind: 'best' | 'pv' | 'hint' }[] = [];
    if (this.hint && viewingLive) arrows.push({ uci: this.hint, kind: 'hint' });

    const panel = $('#analysis');
    if (!li) {
      panel.innerHTML = `<p class="analysis-empty">${t.play.analysisEmpty}</p>`;
      this.board.setArrows(arrows);
      return;
    }
    const { info, color, engine } = li;
    const ev = this.toWhiteEval(info, color);
    const nps = info.timeMs > 0 ? Math.round((info.nodes * 1000) / info.timeMs) : 0;
    const pv = info.pvSan.slice(0, 12).join(' ');
    panel.innerHTML = `
      <div class="analysis-head">
        <span class="analysis-score ${ev.mate !== null && evaluates ? 'mate' : ''}">${evaluates ? formatEval(ev) : '—'}</span>
        <span class="analysis-engine" style="--engine-accent:${metaFor(engine).accent}">
          ${this.engineName(engine)} · ${color === 'white' ? t.common.whiteLower : t.common.blackLower}
        </span>
      </div>
      <div class="stats">
        <div title="${t.play.depthTitle}"><span>${t.play.depth}</span><b>${info.depth}${info.seldepth > info.depth ? `/${info.seldepth}` : ''}</b></div>
        <div><span>${t.play.nodes}</span><b>${formatNumber(info.nodes)}</b></div>
        <div><span>${t.play.nps}</span><b>${nps ? formatNumber(nps) : '—'}</b></div>
        <div><span>${t.play.time}</span><b>${(info.timeMs / 1000).toFixed(2)} s</b></div>
      </div>
      <div class="pv"><span class="pv-label">${t.play.pv}</span><span class="pv-moves">${pv || '—'}</span></div>`;

    if (aids.arrows && viewingLive && this.thinking !== null && info.pv.length > 0) {
      arrows.push({ uci: info.pv[0], kind: 'best' });
      if (info.pv[1]) arrows.push({ uci: info.pv[1], kind: 'pv' });
    }
    this.board.setArrows(arrows);
  }

  private renderControls() {
    const eve = this.isEngineVsEngine;
    const ongoing = this.status?.result === 'ongoing';
    const pauseBtn = $<HTMLButtonElement>('#btn-pause');
    pauseBtn.hidden = !eve;
    pauseBtn.disabled = !ongoing || this.stopped;

    const end = $<HTMLButtonElement>('#btn-end');
    end.hidden = !ongoing || this.stopped;
    end.classList.toggle('confirm', !!this.endConfirm);
    end.textContent = eve ? t.play.stop : this.endConfirm ? t.play.resignConfirm : t.play.resign;
    end.title = eve ? t.play.stopTitle : t.play.resignTitle;
    pauseBtn.textContent = this.paused ? t.play.resume : t.play.pause;

    const undo = $<HTMLButtonElement>('#btn-undo');
    undo.hidden = !this.settings.allowUndo;
    undo.disabled = this.history.length === 0 || !!this.forcedEnd || this.stopped;

    const hint = $<HTMLButtonElement>('#btn-hint');
    hint.hidden = eve || this.settings.hints === 0;
    hint.disabled = !this.humanToMove || !this.live || this.hintPending || this.hintsLeft === 0;
    hint.textContent = this.hintsLeft < 0 ? t.play.hint : t.play.hintsLeft(this.hintsLeft);

    $<HTMLButtonElement>('#nav-first').disabled = this.viewPly === 0;
    $<HTMLButtonElement>('#nav-prev').disabled = this.viewPly === 0;
    $<HTMLButtonElement>('#nav-next').disabled = this.live;
    $<HTMLButtonElement>('#nav-last').disabled = this.live;
  }

  private showGameOver(status: EndStatus) {
    const el = $('#gameover');
    const title =
      status.result === 'draw' ? t.play.draw : status.result === 'white' ? t.play.whiteWins : t.play.blackWins;
    el.querySelector('.gameover-title')!.textContent = title;
    let reason =
      status.reason === 'timeout' && status.result === 'draw'
        ? t.play.timeoutNoMaterial
        : REASON_TEXT[status.reason] ?? '';
    if (this.blindView) {
      const k = this.blindView.illegalAttempts;
      reason += t.play.blindTally(k);
    }
    el.querySelector('.gameover-reason')!.textContent = reason;
    // La mascota celebra, se lamenta o se encoge de hombros según el resultado para el humano
    const human: Color | null = this.isEngineVsEngine ? null : this.config.white.kind === 'human' ? 'white' : 'black';
    const outcome = status.result === 'draw' ? 'draw' : human === null || status.result === human ? 'win' : 'loss';
    const winner = status.result === 'draw' ? undefined : this.player(status.result as Color);
    this.coach.gameOver(outcome, REASON_TEXT[status.reason] ?? '', winner?.kind === 'engine' ? this.engineName(winner.engine) : undefined);
    setMood(el.querySelector('.gameover-mascot .mascot'), human === null && outcome !== 'draw' ? 'happy' : this.coach.moodFor(outcome));
    el.classList.add('show');
  }

  /** Motor contra motor detenido: el mismo aviso de fin, sin ganador. */
  private showStopped() {
    const el = $('#gameover');
    el.querySelector('.gameover-title')!.textContent = t.play.stopped;
    el.querySelector('.gameover-reason')!.textContent = t.play.stoppedReason(Math.ceil(this.history.length / 2));
    setMood(el.querySelector('.gameover-mascot .mascot'), 'idle');
    el.classList.add('show');
  }

  // ------------------------------------------------------------------ Exportar

  pgn(): string {
    const resultMap = { white: '1-0', black: '0-1', draw: '1/2-1/2', ongoing: '*' } as const;
    const result = resultMap[this.status?.result ?? 'ongoing'];
    const name = (p: PlayerConfig) => (p.kind === 'human' ? t.common.human : this.engineName(p.engine));
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
    const headers = [
      `[Event "${t.play.pgnEvent}"]`,
      `[Date "${date}"]`,
      `[White "${name(this.config.white)}"]`,
      `[Black "${name(this.config.black)}"]`,
      `[Result "${result}"]`,
    ];
    const clock = clockOf(this.settings);
    if (clock) headers.push(`[TimeControl "${clock.baseMs / 1000}+${clock.incMs / 1000}"]`);
    // Termination con los valores del estándar PGN: abandono es un final «normal»; detenida, sin terminar
    if (this.forcedEnd?.reason === 'timeout') headers.push(`[Termination "time forfeit"]`);
    else if (this.forcedEnd?.reason === 'resign') headers.push(`[Termination "normal"]`);
    else if (this.stopped) headers.push(`[Termination "unterminated"]`);
    if (this.config.variant === 'chess960') headers.push(`[Variant "Chess960"]`);
    if (this.startFen !== START_FEN) headers.push(`[SetUp "1"]`, `[FEN "${this.startFen}"]`);
    let body = '';
    const blackFirst = this.startFen.split(' ')[1] === 'b';
    let n = Number(this.startFen.split(' ')[5] ?? 1);
    this.history.forEach((h, i) => {
      const whiteMove = blackFirst ? i % 2 === 1 : i % 2 === 0;
      if (whiteMove) body += `${n}. `;
      else if (i === 0) body += `${n}... `;
      body += `${h.san} `;
      if (!whiteMove) n++;
    });
    if (this.forcedEnd?.reason === 'resign') body += `{${t.play.pgnResigns(this.forcedEnd.result === 'white' ? 'black' : 'white')}} `;
    return `${headers.join('\n')}\n\n${body}${result}\n`;
  }

  currentFen(): string {
    return this.viewPly > 0 ? this.history[this.viewPly - 1].fen : this.startFen;
  }

  // ------------------------------------------------------------------ Controles

  private bindControls() {
    $('#btn-undo').addEventListener('click', () => this.takeback());
    $('#btn-pause').addEventListener('click', () => this.togglePause());
    $('#btn-end').addEventListener('click', () => this.endGame());
    // Al cerrar o recargar se guarda el tiempo que marca el reloj en ese momento
    window.addEventListener('pagehide', () => this.persist());
    $('#btn-hint').addEventListener('click', () => void this.showHint());
    $('#btn-flip').addEventListener('click', () => {
      this.board.setOrientation(other(this.board.getOrientation()));
      this.renderAll(false);
    });
    $('#nav-first').addEventListener('click', () => this.goTo(0));
    $('#nav-prev').addEventListener('click', () => this.goTo(this.viewPly - 1));
    $('#nav-next').addEventListener('click', () => this.goTo(this.viewPly + 1));
    $('#nav-last').addEventListener('click', () => this.goTo(this.history.length));
    $('#moves').addEventListener('click', (e) => {
      const ply = (e.target as HTMLElement).dataset.ply;
      if (ply) this.goTo(Number(ply));
    });
    document.querySelectorAll<HTMLElement>('[data-tab]').forEach((tab) =>
      tab.addEventListener('click', () => {
        document.querySelectorAll<HTMLElement>('[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
        document.querySelectorAll<HTMLElement>('[data-tabpanel]').forEach((p) => (p.hidden = p.dataset.tabpanel !== tab.dataset.tab));
      }),
    );
    $('#gameover-close').addEventListener('click', () => $('#gameover').classList.remove('show'));

    document.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, dialog[open]')) return;
      if ($('#view-play').hidden || $('.play-layout').classList.contains('blind')) return;
      if (e.key === 'ArrowLeft') this.goTo(this.viewPly - 1);
      else if (e.key === 'ArrowRight') this.goTo(this.viewPly + 1);
      else if (e.key === 'ArrowUp' || e.key === 'Home') this.goTo(0);
      else if (e.key === 'ArrowDown' || e.key === 'End') this.goTo(this.history.length);
      else if (e.key.toLowerCase() === 'f') $('#btn-flip').click();
      else return;
      e.preventDefault();
    });
  }
}
