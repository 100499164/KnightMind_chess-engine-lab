// Piezas de dibujo compartidas por los guiones del estudio: barras, medidor, cascada, árbol y gráfica de
// líneas. Devuelven HTML/SVG como texto; el estilo vive en styles/explainers.css (prefijo xv-).
import { fmt, t } from '../i18n';

export const MATE = 30000;

/** Centipeones → peones con un decimal ("+1.2", "−0.4", "M" si es mate). */
export function pawns(cp: number, sign = false): string {
  if (Math.abs(cp) > MATE) return cp > 0 ? '+∞' : '−∞';
  if (Math.abs(cp) >= MATE - 100) return cp > 0 ? 'M' : '−M';
  const v = fmt(Math.abs(cp) / 100, 1);
  if (cp < 0 && v !== fmt(0, 1)) return `−${v}`;
  return sign && cp > 0 ? `+${v}` : v;
}

export const squareName = (sq: number) => 'abcdefgh'[sq & 7] + ((sq >> 3) + 1);

/** Pieza (letra FEN) en una casilla 0–63, o '' si está vacía. */
export function pieceAt(fen: string, sq: number): string {
  const row = fen.split(' ')[0].split('/')[7 - (sq >> 3)];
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

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ------------------------------------------------------------------ Barras

export type Tone = 'chosen' | 'considered' | 'discarded' | 'neutral';

export interface BarRow {
  label: string;
  /** Proporción de la barra en [0, 1]; negativa dibuja hacia la izquierda en `diverging`. */
  value: number;
  text: string;
  tone?: Tone;
  note?: string;
}

/** Lista de barras horizontales: etiqueta · barra · valor. `diverging` centra el cero. */
export function bars(rows: BarRow[], opts: { diverging?: boolean; label?: string; wide?: boolean } = {}): string {
  const items = rows
    .map((r) => {
      const v = Math.max(-1, Math.min(1, r.value));
      const style = opts.diverging
        ? `--from:${50 + Math.min(0, v) * 50}%;--to:${50 + Math.max(0, v) * 50}%`
        : `--from:0%;--to:${Math.max(0, v) * 100}%`;
      return `<li class="xv-bar-row ${r.tone ?? 'considered'}">
          <span class="xv-bar-label">${r.label}</span>
          <span class="xv-bar${opts.diverging ? ' diverging' : ''}" style="${style}"><i></i></span>
          <span class="xv-bar-text">${r.text}</span>
          ${r.note ? `<small class="xv-bar-note">${r.note}</small>` : ''}
        </li>`;
    })
    .join('');
  return `<ol class="xv-bars${opts.wide ? ' wide' : ''}"${opts.label ? ` aria-label="${opts.label}"` : ''}>${items}</ol>`;
}

/** Dos barras por fila (p. ej. prioridad frente a visitas), con leyenda. */
export function pairedBars(
  rows: { label: string; a: number; b: number; aText: string; bText: string; tone?: Tone }[],
  names: [string, string],
): string {
  const items = rows
    .map(
      (r) => `<li class="xv-pair-row ${r.tone ?? 'considered'}">
        <span class="xv-bar-label">${r.label}</span>
        <span class="xv-pair">
          <span class="xv-bar s1" style="--from:0%;--to:${Math.min(1, r.a) * 100}%" title="${names[0]}: ${r.aText}"><i></i></span>
          <span class="xv-bar s2" style="--from:0%;--to:${Math.min(1, r.b) * 100}%" title="${names[1]}: ${r.bText}"><i></i></span>
        </span>
        <span class="xv-bar-text">${r.aText}<br />${r.bText}</span>
      </li>`,
    )
    .join('');
  return `${legend([
    ['s1', names[0]],
    ['s2', names[1]],
  ])}<ol class="xv-bars paired">${items}</ol>`;
}

export function legend(items: [string, string][]): string {
  return `<p class="xv-legend">${items.map(([cls, label]) => `<span class="xv-key ${cls}"><i></i>${label}</span>`).join('')}</p>`;
}

// ------------------------------------------------------------------ Cifras

/** Fila de cifras destacadas. */
export function stats(items: { label: string; value: string; note?: string; tone?: Tone }[]): string {
  return `<div class="xv-stats">${items
    .map(
      (s) => `<div class="${s.tone ?? ''}"><span>${s.label}</span><b>${s.value}</b>${s.note ? `<small>${s.note}</small>` : ''}</div>`,
    )
    .join('')}</div>`;
}

/** Medidor de probabilidad de ganar de las blancas (0–100). */
export function meter(whitePct: number, caption: string): string {
  const pct = Math.max(0, Math.min(100, whitePct));
  return `<figure class="xv-meter">
      <div class="xv-meter-track" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${caption}">
        <i style="width:${pct}%"></i><span class="xv-meter-mid"></span>
      </div>
      <figcaption><span>${t.explain.white} ${fmt(pct, 0)}%</span><span>${caption}</span><span>${fmt(100 - pct, 0)}% ${t.explain.black}</span></figcaption>
    </figure>`;
}

/** Cascada horizontal: cada término mueve el total desde donde lo dejó el anterior. */
export function waterfall(items: { label: string; value: number; text: string }[], totalLabel: string, totalText: string): string {
  let run = 0;
  const points = [0];
  for (const it of items) points.push((run += it.value));
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const span = Math.max(hi - lo, 1);
  const pos = (v: number) => ((v - lo) / span) * 100;
  run = 0;
  const rows = items
    .map((it) => {
      const from = run;
      run += it.value;
      const a = pos(Math.min(from, run));
      const b = pos(Math.max(from, run));
      const tone = Math.abs(it.value) < 0.5 ? 'zero' : it.value > 0 ? 'up' : 'down';
      return `<li class="xv-fall-row ${tone}"><span class="xv-bar-label">${it.label}</span>
        <span class="xv-fall"><i style="left:${a}%;width:${Math.max(b - a, 0.6)}%"></i><span class="xv-fall-zero" style="left:${pos(0)}%"></span></span>
        <span class="xv-bar-text">${it.text}</span></li>`;
    })
    .join('');
  return `<ol class="xv-falls">${rows}
      <li class="xv-fall-row total"><span class="xv-bar-label">${totalLabel}</span>
        <span class="xv-fall"><i style="left:${pos(Math.min(0, run))}%;width:${Math.max(Math.abs(pos(run) - pos(0)), 0.6)}%"></i><span class="xv-fall-zero" style="left:${pos(0)}%"></span></span>
        <span class="xv-bar-text">${totalText}</span></li>
    </ol>`;
}

/** Fila de jugadas como fichas, con la marcada resaltada. */
export function chips(items: string[], active = -1, cls = ''): string {
  return `<ol class="xv-chips ${cls}">${items.map((s, i) => `<li${i === active ? ' class="on"' : ''}>${s}</li>`).join('')}</ol>`;
}

// ------------------------------------------------------------------ Árbol

export interface TreeShape {
  id: number;
  parent: number;
  depth: number;
}

export interface TreeLayout {
  x: (id: number) => number;
  y: (id: number) => number;
  width: number;
  height: number;
  children: number[][];
}

/** Hojas repartidas a lo ancho por orden de recorrido; cada padre centrado sobre sus hijos. */
export function layoutTree(nodes: TreeShape[], opts: { gap?: number; rowH?: number; top?: number } = {}): TreeLayout {
  const gap = opts.gap ?? 34;
  const rowH = opts.rowH ?? 92;
  const top = opts.top ?? 26;
  const children: number[][] = nodes.map(() => []);
  for (const n of nodes) if (n.parent >= 0) children[n.parent].push(n.id);
  const pos: number[] = new Array(nodes.length).fill(0);
  let leafX = 0;
  const place = (id: number) => {
    if (!children[id].length) {
      pos[id] = leafX++;
      return;
    }
    children[id].forEach(place);
    pos[id] = (pos[children[id][0]] + pos[children[id].at(-1)!]) / 2;
  };
  place(0);
  const depth = Math.max(...nodes.map((n) => n.depth));
  const width = Math.max(leafX, 4) * gap;
  const offset = (width - leafX * gap) / 2;
  return {
    x: (id) => gap / 2 + pos[id] * gap + offset,
    y: (id) => top + nodes[id].depth * rowH,
    width,
    height: depth * rowH + top + 40,
    children,
  };
}

/** Desplaza un contenedor con scroll horizontal para centrar la coordenada x del SVG. */
export function focusScroll(scroller: HTMLElement, x: number, width: number, smooth: boolean) {
  if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
  const target = (x / width) * scroller.scrollWidth - scroller.clientWidth / 2;
  scroller.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' });
}

// ------------------------------------------------------------------ Gráfica de líneas

export interface Series {
  label: string;
  values: number[];
  /** s1, s2, s3 (colores categóricos en orden fijo) u other (gris). */
  cls: 's1' | 's2' | 's3' | 'other';
}

/**
 * Líneas sobre una escala x logarítmica (iteraciones) y y en [0, 1] (proporción). Rótulo directo al final de
 * cada línea y leyenda arriba; cada punto lleva su valor en un <title> para el cursor.
 */
export function lineChart(xs: number[], series: Series[], opts: { upTo?: number; yLabel: string; xLabel: string; yMax?: number }): string {
  const W = 560;
  const H = 220;
  const pad = { l: 40, r: 76, t: 12, b: 32 };
  const lx = (x: number) => Math.log10(Math.max(1, x));
  const x0 = lx(xs[0]);
  const x1 = Math.max(lx(xs.at(-1)!), x0 + 1);
  const X = (x: number) => pad.l + ((lx(x) - x0) / (x1 - x0)) * (W - pad.l - pad.r);
  // Eje y hasta el siguiente 10 % por encima del máximo, con cuatro divisiones
  const yMax = Math.min(1, Math.max(0.1, Math.ceil((opts.yMax ?? 1) * 10) / 10));
  const Y = (v: number) => pad.t + (1 - v / yMax) * (H - pad.t - pad.b);
  const n = Math.min(xs.length, (opts.upTo ?? xs.length - 1) + 1);
  let grid = '';
  for (const v of [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax)) {
    grid += `<line class="xv-grid" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}" />`;
    grid += `<text class="xv-axis" x="${pad.l - 6}" y="${Y(v) + 3.5}" text-anchor="end">${fmt(v * 100, yMax < 0.4 ? 1 : 0)}%</text>`;
  }
  for (let p = 1; p <= xs.at(-1)!; p *= 10) {
    if (p < xs[0]) continue;
    grid += `<text class="xv-axis" x="${X(p)}" y="${H - pad.b + 16}" text-anchor="middle">${fmt(p)}</text>`;
  }
  grid += `<text class="xv-axis title" x="${W - pad.r}" y="${H - 4}" text-anchor="end">${opts.xLabel}</text>`;
  let lines = '';
  const ends: { y: number; label: string; cls: string }[] = [];
  for (const s of series) {
    const pts = s.values.slice(0, n).map((v, i) => [X(xs[i]), Y(v)] as const);
    if (!pts.length) continue;
    lines += `<path class="xv-line ${s.cls}" d="M${pts.map((p) => p.join(',')).join(' L')}" />`;
    pts.forEach(([x, y], i) => {
      lines += `<circle class="xv-dot ${s.cls}" cx="${x}" cy="${y}" r="${i === pts.length - 1 ? 4 : 2.2}"><title>${s.label} · ${fmt(xs[i])}: ${fmt(s.values[i] * 100, 0)}%</title></circle>`;
    });
    ends.push({ y: pts.at(-1)![1], label: s.label, cls: s.cls });
  }
  // Rótulos al final de cada línea, separados para que no se pisen
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 13);
  // Si la pila se sale por debajo del eje (todas las líneas abajo, al principio), se sube entera
  const overflow = ends.length ? ends.at(-1)!.y - (H - pad.b) : 0;
  if (overflow > 0) for (const e of ends) e.y -= overflow;
  const lastX = X(xs[n - 1]);
  const labels = ends.map((e) => `<text class="xv-end ${e.cls}" x="${lastX + 8}" y="${e.y + 4}">${e.label}</text>`).join('');
  return `<svg class="xv-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${opts.yLabel}">${grid}${lines}${labels}</svg>`;
}
