// Tablero interactivo: casillas en rejilla CSS, piezas como elementos absolutos animados con
// transform, flechas en una capa SVG. Casillas indexadas como en el motor: a1 = 0 ... h8 = 63.
import type { Color, LegalMove } from '../engine/types';
import { t } from '../i18n';

const PIECE_BASE = `${import.meta.env.BASE_URL}pieces/cburnett/`;
const FILES = 'abcdefgh';

export type PieceCode = 'wK' | 'wQ' | 'wR' | 'wB' | 'wN' | 'wP' | 'bK' | 'bQ' | 'bR' | 'bB' | 'bN' | 'bP';

export function pieceUrl(code: PieceCode): string {
  return `${PIECE_BASE}${code}.svg`;
}

/** Coloca las piezas de la parte de colocación de una FEN. */
export function parsePlacement(fen: string): Map<number, PieceCode> {
  const out = new Map<number, PieceCode>();
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, i) => {
    const rank = 7 - i;
    let file = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        file += Number(ch);
        continue;
      }
      const color = ch === ch.toUpperCase() ? 'w' : 'b';
      out.set(rank * 8 + file, `${color}${ch.toUpperCase()}` as PieceCode);
      file++;
    }
  });
  return out;
}

export const squareName = (sq: number) => FILES[sq & 7] + ((sq >> 3) + 1);
export const squareIndex = (name: string) => (Number(name[1]) - 1) * 8 + FILES.indexOf(name[0]);

export interface BoardOptions {
  /** El usuario ha elegido una jugada (ya validada contra las legales). */
  onMove: (uci: string) => void;
}

export type ArrowKind = 'best' | 'pv' | 'hint' | 'policy';

interface Arrow {
  from: number;
  to: number;
  kind: ArrowKind;
  /** 0–1: grosor y opacidad (las flechas de política dibujan así su probabilidad). */
  weight?: number;
}

/** Casilla teñida: `value` en [-1, 1] (positivo frío, negativo cálido) y un rótulo corto opcional. */
export interface HeatCell {
  sq: number;
  value: number;
  label?: string;
}

let boardCount = 0;

export class Board {
  private readonly root: HTMLElement;
  private readonly squaresEl: HTMLElement;
  private readonly piecesEl: HTMLElement;
  private readonly arrowsEl: SVGSVGElement;
  private readonly squareEls: HTMLElement[] = [];
  private pieceEls = new Map<number, { el: HTMLElement; code: PieceCode }>();

  private orientation: Color = 'white';
  private legal: LegalMove[] = [];
  private movableColor: Color | null = null;
  private selected: number | null = null;
  private lastMove: [number, number] | null = null;
  private checkSquare: number | null = null;
  private arrows: Arrow[] = [];
  private heat: HeatCell[] = [];
  private badge: { sq: number; html: string } | null = null;
  private badgeEl: HTMLElement | null = null;
  private promoEl: HTMLElement | null = null;
  private readonly uid = `b${++boardCount}`;  // ids de los marcadores SVG únicos por tablero

  private drag: {
    from: number;
    el: HTMLElement;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    wasSelected: boolean;
  } | null = null;

  constructor(root: HTMLElement, private readonly opts: BoardOptions) {
    this.root = root;
    root.classList.add('board');
    root.innerHTML = '';

    this.squaresEl = document.createElement('div');
    this.squaresEl.className = 'board-squares';
    for (let i = 0; i < 64; i++) {
      const sq = document.createElement('div');
      sq.className = 'square';
      this.squaresEl.appendChild(sq);
    }
    this.piecesEl = document.createElement('div');
    this.piecesEl.className = 'board-pieces';
    this.arrowsEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.arrowsEl.classList.add('board-arrows');
    this.arrowsEl.setAttribute('viewBox', '0 0 8 8');
    this.arrowsEl.innerHTML = `<defs>${(['best', 'pv', 'hint', 'policy'] as const)
      .map(
        (k) => `<marker id="${this.uid}-head-${k}" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto">
          <path d="M0,0 L4,2 L0,4 Z" class="arrowhead ${k}" /></marker>`,
      )
      .join('')}</defs>`;

    root.append(this.squaresEl, this.piecesEl, this.arrowsEl);
    this.squareEls = Array.from(this.squaresEl.children) as HTMLElement[];
    this.layoutSquares();

    root.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    root.addEventListener('pointermove', (e) => this.onPointerMove(e));
    root.addEventListener('pointerup', (e) => this.onPointerUp(e));
    root.addEventListener('pointercancel', () => this.cancelDrag());
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ------------------------------------------------------------------ API pública

  setOrientation(color: Color) {
    if (color === this.orientation) return;
    this.orientation = color;
    this.layoutSquares();
    for (const [sq, p] of this.pieceEls) this.placeElement(p.el, sq);
    this.renderArrows();
    this.renderBadge();
  }

  getOrientation(): Color {
    return this.orientation;
  }

  /** Muestra una posición. Las piezas que cambian de casilla se animan. */
  setPosition(fen: string, opts: { lastMove?: [number, number] | null; check?: number | null; animate?: boolean } = {}) {
    const target = parsePlacement(fen);
    const animate = opts.animate ?? true;
    this.lastMove = opts.lastMove ?? null;
    this.checkSquare = opts.check ?? null;
    this.closePromotion();
    this.selected = null;

    const old = this.pieceEls;
    const next = new Map<number, { el: HTMLElement; code: PieceCode }>();

    // 1) Piezas que no se han movido
    for (const [sq, code] of target) {
      const o = old.get(sq);
      if (o && o.code === code) {
        next.set(sq, o);
        old.delete(sq);
      }
    }
    // 2) Piezas que se han movido: se reutiliza el elemento más cercano del mismo tipo
    for (const [sq, code] of target) {
      if (next.has(sq)) continue;
      let bestSq = -1;
      let bestDist = Infinity;
      for (const [osq, o] of old) {
        if (o.code !== code) continue;
        const d = Math.hypot((osq & 7) - (sq & 7), (osq >> 3) - (sq >> 3));
        if (d < bestDist) {
          bestDist = d;
          bestSq = osq;
        }
      }
      if (bestSq >= 0) {
        const o = old.get(bestSq)!;
        old.delete(bestSq);
        o.el.classList.toggle('animate', animate);
        this.placeElement(o.el, sq);
        next.set(sq, o);
      } else {
        const el = this.createPiece(code);
        this.placeElement(el, sq);
        if (animate) {
          el.classList.add('fade-in');
          requestAnimationFrame(() => el.classList.remove('fade-in'));
        }
        next.set(sq, { el, code });
      }
    }
    // 3) Piezas capturadas
    for (const o of old.values()) {
      if (animate) {
        o.el.classList.add('fade-out');
        setTimeout(() => o.el.remove(), 200);
      } else {
        o.el.remove();
      }
    }

    this.pieceEls = next;
    this.renderHighlights();
  }

  /** Jugadas legales y qué bando puede mover el usuario (null = nadie). */
  setInteractive(color: Color | null, legal: LegalMove[]) {
    this.movableColor = color;
    this.legal = color ? legal : [];
    this.selected = null;
    this.root.classList.toggle('interactive', color !== null);
    this.renderHighlights();
  }

  /** Ayudas visuales: puntos de jugadas legales, última jugada y coordenadas. */
  setDisplay(opts: { legalDots: boolean; lastMove: boolean; coords: boolean }) {
    this.root.classList.toggle('no-legal', !opts.legalDots);
    this.root.classList.toggle('no-last', !opts.lastMove);
    this.root.classList.toggle('no-coords', !opts.coords);
  }

  setArrows(arrows: { uci: string; kind: ArrowKind; weight?: number }[]) {
    this.arrows = arrows
      .filter((a) => a.uci.length >= 4)
      .map((a) => ({
        from: squareIndex(a.uci.slice(0, 2)),
        to: squareIndex(a.uci.slice(2, 4)),
        kind: a.kind,
        weight: a.weight,
      }));
    this.renderArrows();
  }

  /** Pone un distintivo (HTML) en la esquina de una casilla, p. ej. la clase de la última jugada. */
  setBadge(badge: { sq: number; html: string } | null) {
    this.badge = badge;
    this.renderBadge();
  }

  /** Tiñe casillas (mapas de calor de los explicadores). Lista vacía para quitarlo. */
  setHeat(cells: HeatCell[]) {
    this.heat = cells;
    this.renderHeat();
  }

  // ------------------------------------------------------------------ Geometría

  private viewCoords(sq: number): [number, number] {
    const file = sq & 7;
    const rank = sq >> 3;
    return this.orientation === 'white' ? [file, 7 - rank] : [7 - file, rank];
  }

  private layoutSquares() {
    for (let sq = 0; sq < 64; sq++) {
      const el = this.squareEls[sq];
      const [col, row] = this.viewCoords(sq);
      el.style.gridColumn = String(col + 1);
      el.style.gridRow = String(row + 1);
      el.classList.toggle('light', ((sq & 7) + (sq >> 3)) % 2 === 1);
      el.classList.toggle('dark', ((sq & 7) + (sq >> 3)) % 2 === 0);
      el.dataset.square = String(sq);
      // Coordenadas en el borde visible
      el.innerHTML = '';
      if (row === 7) el.insertAdjacentHTML('beforeend', `<span class="coord file">${FILES[sq & 7]}</span>`);
      if (col === 0) el.insertAdjacentHTML('beforeend', `<span class="coord rank">${(sq >> 3) + 1}</span>`);
    }
    this.renderHeat();
  }

  private renderBadge() {
    if (!this.badge) {
      this.badgeEl?.remove();
      this.badgeEl = null;
      return;
    }
    if (!this.badgeEl) {
      this.badgeEl = document.createElement('div');
      this.badgeEl.className = 'board-badge';
      this.root.appendChild(this.badgeEl);
    }
    this.badgeEl.innerHTML = this.badge.html;
    this.placeElement(this.badgeEl, this.badge.sq);
  }

  private renderHeat() {
    for (const el of this.squareEls) el.querySelector('.heat')?.remove();
    for (const c of this.heat) {
      const span = document.createElement('span');
      span.className = 'heat';
      const v = Math.max(-1, Math.min(1, c.value));
      span.style.setProperty('--heat', String(Math.abs(v)));
      span.classList.add(v >= 0 ? 'pos' : 'neg');
      if (c.label) span.dataset.label = c.label;
      this.squareEls[c.sq].appendChild(span);
    }
  }

  private placeElement(el: HTMLElement, sq: number) {
    const [col, row] = this.viewCoords(sq);
    el.style.transform = `translate(${col * 100}%, ${row * 100}%)`;
    el.dataset.square = String(sq);
  }

  private squareFromPoint(x: number, y: number): number | null {
    const rect = this.root.getBoundingClientRect();
    const col = Math.floor(((x - rect.left) / rect.width) * 8);
    const row = Math.floor(((y - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return this.orientation === 'white' ? (7 - row) * 8 + col : row * 8 + (7 - col);
  }

  private createPiece(code: PieceCode): HTMLElement {
    const el = document.createElement('div');
    el.className = 'piece';
    el.style.backgroundImage = `url("${pieceUrl(code)}")`;
    el.dataset.piece = code;
    this.piecesEl.appendChild(el);
    return el;
  }

  // ------------------------------------------------------------------ Resaltados

  private renderHighlights() {
    for (let sq = 0; sq < 64; sq++) {
      const el = this.squareEls[sq];
      el.classList.remove('last-move', 'selected', 'target', 'target-capture', 'check');
    }
    if (this.lastMove) for (const sq of this.lastMove) this.squareEls[sq].classList.add('last-move');
    if (this.checkSquare !== null) this.squareEls[this.checkSquare].classList.add('check');
    if (this.selected !== null) {
      this.squareEls[this.selected].classList.add('selected');
      for (const m of this.legal) {
        if (m.from !== this.selected) continue;
        this.squareEls[m.to].classList.add(m.capture ? 'target-capture' : 'target');
      }
    }
  }

  private renderArrows() {
    this.arrowsEl.querySelectorAll('line').forEach((l) => l.remove());
    for (const a of this.arrows) {
      const [x1, y1] = this.viewCoords(a.from);
      const [x2, y2] = this.viewCoords(a.to);
      // Acortar la flecha para que la punta no tape la pieza de destino
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const shorten = 0.35;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(x1 + 0.5));
      line.setAttribute('y1', String(y1 + 0.5));
      line.setAttribute('x2', String(x2 + 0.5 - (dx / len) * shorten));
      line.setAttribute('y2', String(y2 + 0.5 - (dy / len) * shorten));
      line.setAttribute('class', `arrow ${a.kind}`);
      if (a.weight !== undefined) {
        const w = Math.max(0, Math.min(1, a.weight));
        line.style.strokeWidth = String(0.05 + 0.22 * w);
        line.style.opacity = String(0.3 + 0.65 * w);
      }
      line.setAttribute('marker-end', `url(#${this.uid}-head-${a.kind})`);
      this.arrowsEl.appendChild(line);
    }
  }

  // ------------------------------------------------------------------ Interacción

  private canMoveFrom(sq: number): boolean {
    const p = this.pieceEls.get(sq);
    if (!p || !this.movableColor) return false;
    return p.code[0] === this.movableColor[0] && this.legal.some((m) => m.from === sq);
  }

  private onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || this.promoEl) return;
    const sq = this.squareFromPoint(e.clientX, e.clientY);
    if (sq === null) return;

    // Segundo clic sobre una casilla de destino
    // (en Chess960 la casilla de destino del enroque es la propia torre: se prueba antes la jugada)
    const selectedHasMove = this.selected !== null && this.legal.some((m) => m.from === this.selected && m.to === sq);
    if (this.selected !== null && sq !== this.selected && (selectedHasMove || !this.canMoveFrom(sq))) {
      this.tryMove(this.selected, sq);
      return;
    }

    if (!this.canMoveFrom(sq)) {
      this.selected = null;
      this.renderHighlights();
      return;
    }

    const wasSelected = this.selected === sq;
    this.selected = sq;
    this.renderHighlights();
    const piece = this.pieceEls.get(sq)!;
    this.drag = {
      from: sq,
      el: piece.el,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      wasSelected,
    };
    this.root.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  private onPointerMove(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
    if (!d.moved) {
      d.moved = true;
      d.el.classList.remove('animate');
      d.el.classList.add('dragging');
    }
    const rect = this.root.getBoundingClientRect();
    const size = rect.width / 8;
    const x = e.clientX - rect.left - size / 2;
    const y = e.clientY - rect.top - size / 2;
    d.el.style.transform = `translate(${(x / size) * 100}%, ${(y / size) * 100}%)`;
  }

  private onPointerUp(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    this.drag = null;
    d.el.classList.remove('dragging');
    const target = this.squareFromPoint(e.clientX, e.clientY);

    if (d.moved) {
      if (target !== null && target !== d.from && this.tryMove(d.from, target, false)) return;
      this.placeElement(d.el, d.from);
      return;
    }
    // Clic simple sobre la pieza ya seleccionada: deseleccionar
    if (d.wasSelected && target === d.from) {
      this.selected = null;
      this.renderHighlights();
    }
  }

  private cancelDrag() {
    if (!this.drag) return;
    this.drag.el.classList.remove('dragging');
    this.placeElement(this.drag.el, this.drag.from);
    this.drag = null;
  }

  /** Intenta jugar from→to. Devuelve true si la jugada es legal (o pide promoción). */
  private tryMove(from: number, to: number, animate = true): boolean {
    let candidates = this.legal.filter((m) => m.from === from && m.to === to);
    // Enroque soltando el rey en su casilla final (g1/c1), aunque en Chess960 la jugada vaya a la torre
    if (candidates.length === 0)
      candidates = this.legal.filter((m) => m.castle && m.from === from && (m.to & 56) + (m.to > m.from ? 6 : 2) === to);
    if (candidates.length === 0) {
      this.selected = this.canMoveFrom(to) ? to : null;
      this.renderHighlights();
      return false;
    }
    if (candidates.length > 1) {
      // Promoción: dejar el peón en la casilla de destino mientras se elige la pieza
      const pawn = this.pieceEls.get(from);
      if (pawn) {
        pawn.el.classList.toggle('animate', animate);
        this.placeElement(pawn.el, to);
      }
      this.showPromotion(from, to, candidates);
      return true;
    }
    if (!animate) this.pieceEls.get(from)?.el.classList.remove('animate');
    this.selected = null;
    this.opts.onMove(candidates[0].uci);
    return true;
  }

  private showPromotion(from: number, to: number, moves: LegalMove[]) {
    this.closePromotion();
    const color = this.pieceEls.get(from)?.code[0] ?? 'w';
    const [col, row] = this.viewCoords(to);
    const downwards = row === 0;
    const el = document.createElement('div');
    el.className = 'promotion';
    el.style.left = `${col * 12.5}%`;
    el.style.top = downwards ? '0' : 'auto';
    el.style.bottom = downwards ? 'auto' : '0';
    el.classList.toggle('upwards', !downwards);
    for (const p of ['q', 'n', 'r', 'b'] as const) {
      const move = moves.find((m) => m.promo === p);
      if (!move) continue;
      const btn = document.createElement('button');
      btn.className = 'promotion-choice';
      btn.style.backgroundImage = `url("${pieceUrl(`${color}${p.toUpperCase()}` as PieceCode)}")`;
      btn.title = t.notation.pieces[p.toUpperCase()];
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.closePromotion();
        this.opts.onMove(move.uci);
      });
      el.appendChild(btn);
    }
    const cancel = document.createElement('button');
    cancel.className = 'promotion-cancel';
    cancel.textContent = '✕';
    cancel.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.closePromotion();
      const pawn = this.pieceEls.get(from);
      if (pawn) this.placeElement(pawn.el, from);
      this.selected = null;
      this.renderHighlights();
    });
    el.appendChild(cancel);
    this.root.appendChild(el);
    this.promoEl = el;
  }

  private closePromotion() {
    this.promoEl?.remove();
    this.promoEl = null;
  }
}
