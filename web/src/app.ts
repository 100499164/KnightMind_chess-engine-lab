// Controlador de la aplicación: estado de la partida, turnos humano/motor, historial y paneles.
import { Board } from './board/board';
import { CancelledError, EngineClient } from './engine/client';
import { metaFor } from './engine/meta';
import { Rules, START_FEN } from './engine/rules';
import type { Color, EngineDescriptor, GameStatus, SearchInfo } from './engine/types';
import { EvalBar, EvalGraph, formatEval, formatNumber, type WhiteEval } from './ui/analysis';
import { playSound } from './ui/sound';

export type PlayerConfig = { kind: 'human' } | { kind: 'engine'; engine: string; movetimeMs: number };

export interface GameConfig {
  white: PlayerConfig;
  black: PlayerConfig;
  startFen: string;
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

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

const REASON_TEXT: Record<string, string> = {
  checkmate: 'por jaque mate',
  stalemate: 'por rey ahogado',
  repetition: 'por triple repetición',
  fifty: 'por la regla de los 50 movimientos',
  material: 'por material insuficiente',
};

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
  };
  private startFen = START_FEN;
  private startCheck: number | null = null;
  private history: PlyRecord[] = [];
  private viewPly = 0;               // nº de jugadas mostradas (history.length = en directo)
  private paused = false;
  private thinking: Color | null = null;
  private searchToken = 0;
  private lastInfo: { info: SearchInfo; color: Color; engine: string } | null = null;
  private status: GameStatus | null = null;

  constructor(private readonly rules: Rules) {
    this.engines = rules.engines();
    this.board = new Board($('#board'), { onMove: (uci) => this.onHumanMove(uci) });
    this.evalBar = new EvalBar($('#evalbar'));
    this.graph = new EvalGraph($('#graph'), (ply) => this.goTo(ply + 1));
    this.bindControls();
  }

  engineList(): EngineDescriptor[] {
    return this.engines;
  }

  engineName(id: string): string {
    return this.engines.find((e) => e.id === id)?.name ?? id;
  }

  // ------------------------------------------------------------------ Partida

  newGame(config: GameConfig) {
    this.cancelSearch();
    if (!this.rules.load(config.startFen)) {
      alert('FEN no válida');
      return;
    }
    this.config = config;
    this.startFen = this.rules.fen();
    this.startCheck = this.rules.status().inCheck ? this.rules.kingSquare() : null;
    this.history = [];
    this.viewPly = 0;
    this.paused = false;
    this.lastInfo = null;
    this.client.newGame();

    // Orientación: el humano abajo; en motor vs motor, blancas abajo
    const humanColor = config.white.kind === 'human' ? 'white' : config.black.kind === 'human' ? 'black' : 'white';
    this.board.setOrientation(humanColor);
    this.board.setArrows([]);
    $('#gameover').classList.remove('show');
    this.renderAll(false);
    this.advance();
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

  /** Decide qué pasa a continuación: fin de partida, turno del motor o del humano. */
  private advance() {
    this.status = this.rules.status();
    this.renderAll(true);
    if (this.status.result !== 'ongoing') {
      this.showGameOver(this.status);
      return;
    }
    const turn = this.status.turn;
    const p = this.player(turn);
    if (p.kind === 'engine' && !this.paused) void this.think(turn, p.engine, p.movetimeMs);
  }

  private async think(color: Color, engine: string, movetimeMs: number) {
    const token = ++this.searchToken;
    this.thinking = color;
    this.renderPlayers();
    const meta = metaFor(engine);
    const minDelay = this.isEngineVsEngine ? 250 : 400;
    const started = performance.now();
    let latest: SearchInfo | null = null;

    try {
      const result = await this.client.search({
        startFen: this.startFen,
        moves: this.history.map((h) => h.uci),
        engine,
        movetimeMs: meta.usesTime ? movetimeMs : 0,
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
    this.client.cancel();
  }

  private toWhiteEval(info: SearchInfo, color: Color): WhiteEval {
    const sign = color === 'white' ? 1 : -1;
    return { cp: info.score * sign, mate: info.mate === null ? null : info.mate * sign };
  }

  private onHumanMove(uci: string) {
    if (!this.live || this.status?.result !== 'ongoing') return;
    if (this.player(this.status.turn).kind !== 'human') return;
    this.applyMove(uci, null);
  }

  private applyMove(uci: string, ev: WhiteEval | null) {
    const legal = this.rules.legalMoves().find((m) => m.uci === uci);
    const san = this.rules.play(uci);
    if (!legal || san === null) return;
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
    // Si el usuario estaba revisando jugadas anteriores, no le movemos la vista
    if (this.viewPly === this.history.length - 1) this.viewPly = this.history.length;

    if (status.result !== 'ongoing') playSound('end');
    else if (status.inCheck) playSound('check');
    else if (legal.castle) playSound('castle');
    else if (legal.capture) playSound('capture');
    else playSound('move');

    this.advance();
  }

  /** Deshacer: en humano vs motor vuelve al último turno del humano. */
  takeback() {
    if (this.history.length === 0) return;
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
    }
    this.viewPly = this.history.length;
    this.lastInfo = null;
    this.board.setArrows([]);
    $('#gameover').classList.remove('show');
    this.advance();
  }

  togglePause() {
    if (!this.isEngineVsEngine) return;
    this.paused = !this.paused;
    if (this.paused) this.cancelSearch();
    this.advance();
  }

  // ------------------------------------------------------------------ Navegación

  goTo(ply: number) {
    this.viewPly = Math.max(0, Math.min(ply, this.history.length));
    this.renderAll(true);
  }

  // ------------------------------------------------------------------ Renderizado

  private renderAll(animate: boolean) {
    this.renderBoard(animate);
    this.renderPlayers();
    this.renderMoves();
    this.renderAnalysis();
    this.renderControls();
    this.renderEngineInfo();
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
            <a href="#/motores/${id}">Leer la ficha →</a>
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
    const status = this.status;
    const humanTurn =
      this.live && status && status.result === 'ongoing' && this.player(status.turn).kind === 'human';
    this.board.setInteractive(humanTurn ? status!.turn : null, humanTurn ? this.rules.legalMoves() : []);
  }

  private renderPlayers() {
    const bottom = this.board.getOrientation();
    for (const [slot, color] of [['bottom', bottom], ['top', other(bottom)]] as const) {
      const el = $(`#player-${slot}`);
      const p = this.player(color);
      const name = p.kind === 'human' ? 'Tú' : this.engineName(p.engine);
      const family = p.kind === 'human' ? 'Humano' : metaFor(p.engine).family;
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
          ${this.thinking === color ? '<span class="thinking" aria-label="Pensando"><i></i><i></i><i></i></span>' : ''}
        </span>`;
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
    list.innerHTML = html || '<p class="muted">Aún no hay jugadas.</p>';
    list.querySelector('.move.current')?.scrollIntoView({ block: 'nearest' });
  }

  private moveCell(i: number): string {
    const current = i === this.viewPly - 1 ? ' current' : '';
    return `<span class="move${current}" data-ply="${i + 1}">${this.history[i].san}</span>`;
  }

  private renderAnalysis() {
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

    const panel = $('#analysis');
    if (!li) {
      panel.innerHTML = `<p class="analysis-empty">El análisis del motor aparecerá aquí cuando piense.</p>`;
      this.board.setArrows([]);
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
          ${this.engineName(engine)} · ${color === 'white' ? 'blancas' : 'negras'}
        </span>
      </div>
      <div class="stats">
        <div title="Profundidad / profundidad selectiva"><span>Prof.</span><b>${info.depth}${info.seldepth > info.depth ? `/${info.seldepth}` : ''}</b></div>
        <div><span>Nodos</span><b>${formatNumber(info.nodes)}</b></div>
        <div><span>Nodos/s</span><b>${nps ? formatNumber(nps) : '—'}</b></div>
        <div><span>Tiempo</span><b>${(info.timeMs / 1000).toFixed(2)} s</b></div>
      </div>
      <div class="pv"><span class="pv-label">Línea principal</span><span class="pv-moves">${pv || '—'}</span></div>`;

    const showArrow = viewingLive && this.thinking !== null && info.pv.length > 0;
    this.board.setArrows(showArrow ? [{ uci: info.pv[0], kind: 'best' }, ...(info.pv[1] ? [{ uci: info.pv[1], kind: 'pv' as const }] : [])] : []);
  }

  private renderControls() {
    const eve = this.isEngineVsEngine;
    const pauseBtn = $<HTMLButtonElement>('#btn-pause');
    pauseBtn.hidden = !eve;
    pauseBtn.textContent = this.paused ? '▶ Reanudar' : '❚❚ Pausa';
    $<HTMLButtonElement>('#btn-undo').disabled = this.history.length === 0;
    $<HTMLButtonElement>('#nav-first').disabled = this.viewPly === 0;
    $<HTMLButtonElement>('#nav-prev').disabled = this.viewPly === 0;
    $<HTMLButtonElement>('#nav-next').disabled = this.live;
    $<HTMLButtonElement>('#nav-last').disabled = this.live;
  }

  private showGameOver(status: GameStatus) {
    const el = $('#gameover');
    const title =
      status.result === 'draw' ? 'Tablas' : status.result === 'white' ? 'Ganan las blancas' : 'Ganan las negras';
    el.querySelector('.gameover-title')!.textContent = title;
    el.querySelector('.gameover-reason')!.textContent = REASON_TEXT[status.reason] ?? '';
    el.classList.add('show');
  }

  // ------------------------------------------------------------------ Exportar

  pgn(): string {
    const resultMap = { white: '1-0', black: '0-1', draw: '1/2-1/2', ongoing: '*' } as const;
    const result = resultMap[this.status?.result ?? 'ongoing'];
    const name = (p: PlayerConfig) => (p.kind === 'human' ? 'Humano' : this.engineName(p.engine));
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
    const headers = [
      `[Event "Laboratorio de motores"]`,
      `[Date "${date}"]`,
      `[White "${name(this.config.white)}"]`,
      `[Black "${name(this.config.black)}"]`,
      `[Result "${result}"]`,
    ];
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
    return `${headers.join('\n')}\n\n${body}${result}\n`;
  }

  currentFen(): string {
    return this.viewPly > 0 ? this.history[this.viewPly - 1].fen : this.startFen;
  }

  // ------------------------------------------------------------------ Controles

  private bindControls() {
    $('#btn-undo').addEventListener('click', () => this.takeback());
    $('#btn-pause').addEventListener('click', () => this.togglePause());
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

