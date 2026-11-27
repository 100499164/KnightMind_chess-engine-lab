// Gráficas de las páginas editoriales: la escalera Elo del torneo y la curva de la evolución.
// SVG a mano, una sola serie por gráfica (color de acento), etiquetas directas, tooltip al pasar el
// ratón o al enfocar con el teclado, y una tabla con los mismos datos para quien no vea la gráfica.
import { metaFor } from '../engine/meta';

const SVG = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  parent?.appendChild(node);
  return node;
}

function tooltip(host: HTMLElement): { show(x: number, y: number, rows: [string, string][]): void; hide(): void } {
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  host.appendChild(tip);
  return {
    show(x, y, rows) {
      tip.replaceChildren(
        ...rows.map(([value, label]) => {
          const row = document.createElement('div');
          const b = document.createElement('b');
          b.textContent = value;
          const s = document.createElement('span');
          s.textContent = label;
          row.append(b, s);
          return row;
        }),
      );
      tip.hidden = false;
      const w = tip.offsetWidth;
      const left = Math.max(0, Math.min(x - w / 2, host.clientWidth - w));
      tip.style.transform = `translate(${left}px, ${y - tip.offsetHeight - 12}px)`;
    },
    hide() {
      tip.hidden = true;
    },
  };
}

function table(caption: string, head: string[], rows: string[][]): HTMLDetailsElement {
  const d = document.createElement('details');
  d.className = 'chart-table';
  const s = document.createElement('summary');
  s.textContent = 'Ver los datos';
  const t = document.createElement('table');
  const c = document.createElement('caption');
  c.textContent = caption;
  t.appendChild(c);
  const tr = t.insertRow();
  for (const h of head) {
    const th = document.createElement('th');
    th.textContent = h;
    tr.appendChild(th);
  }
  for (const r of rows) {
    const row = t.insertRow();
    for (const v of r) row.insertCell().textContent = v;
  }
  d.append(s, t);
  return d;
}

// ------------------------------------------------------------------ Escalera Elo

export interface LadderEntry {
  id: string;
  name: string;
  elo: number;
  points: number;
  games: number;
}

/** Barras horizontales ordenadas de más fuerte a más débil, con su Elo escrito al final. */
export function renderLadder(host: HTMLElement, entries: LadderEntry[]) {
  host.classList.add('chart', 'ladder');
  const sorted = [...entries].sort((a, b) => b.elo - a.elo);
  const max = Math.max(...sorted.map((e) => e.elo), 1);
  const list = document.createElement('ol');
  list.className = 'ladder-list';
  const tip = tooltip(host);
  sorted.forEach((e, i) => {
    const li = document.createElement('li');
    li.className = 'ladder-row';
    li.tabIndex = 0;
    li.style.setProperty('--engine-accent', metaFor(e.id).accent);
    li.style.setProperty('--i', String(i));
    const name = document.createElement('a');
    name.className = 'ladder-name display';
    name.href = `#/motores/${e.id}`;
    name.textContent = e.name;
    const family = document.createElement('span');
    family.className = 'ladder-family';
    family.textContent = metaFor(e.id).family;
    const track = document.createElement('span');
    track.className = 'ladder-track';
    const bar = document.createElement('i');
    bar.style.width = `${Math.max(0.6, (e.elo / max) * 100)}%`;
    track.appendChild(bar);
    const value = document.createElement('span');
    value.className = 'ladder-elo num';
    value.textContent = String(e.elo);
    li.append(name, family, track, value);
    const show = () => {
      const r = li.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      const pct = e.games ? ((e.points / e.games) * 100).toFixed(1).replace('.', ',') : '0';
      tip.show(r.left - h.left + r.width * 0.62, r.top - h.top, [
        [`${e.elo} Elo`, e.name],
        [`${String(e.points).replace('.', ',')} / ${e.games}`, `puntos · ${pct} %`],
      ]);
    };
    li.addEventListener('pointerenter', show);
    li.addEventListener('focus', show);
    li.addEventListener('pointerleave', () => tip.hide());
    li.addEventListener('blur', () => tip.hide());
    list.appendChild(li);
  });
  host.appendChild(list);
  host.appendChild(
    table(
      'Elo relativo de cada motor en el torneo',
      ['Motor', 'Elo', 'Puntos', 'Partidas'],
      sorted.map((e) => [e.name, String(e.elo), String(e.points).replace('.', ','), String(e.games)]),
    ),
  );
}

// ------------------------------------------------------------------ Curva de la evolución

export interface EvolutionPoint {
  gen: number;
  anchorScore: number;  // 0..1 contra la evaluación clásica
  material: number[];   // P N B R Q (medio juego)
}

const PIECES = ['P', 'C', 'A', 'T', 'D'];

/** Puntuación del mejor genoma de cada generación contra la evaluación escrita a mano. */
export function renderEvolution(host: HTMLElement, points: EvolutionPoint[]) {
  host.classList.add('chart', 'evo');
  // En pantallas estrechas un lienzo más pequeño mantiene legibles los textos del eje
  const narrow = host.clientWidth > 0 && host.clientWidth < 520;
  const W = narrow ? 380 : 640, H = narrow ? 240 : 280, L = 44, R = narrow ? 40 : 64, T = 16, B = 34;
  const maxGen = Math.max(...points.map((p) => p.gen), 1);
  const x = (g: number) => L + (g / maxGen) * (W - L - R);
  const y = (s: number) => T + (1 - s) * (H - T - B);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'evo-svg' });
  const title = el('title', {}, svg);
  const last = points[points.length - 1];
  title.textContent = `Puntuación contra la evaluación clásica por generación: de ${Math.round(points[0].anchorScore * 100)} % a ${Math.round(last.anchorScore * 100)} %`;

  for (const s of [0, 0.25, 0.5, 0.75, 1]) {
    el('line', { x1: L, x2: W - R, y1: y(s), y2: y(s), class: s === 0.5 ? 'evo-ref' : 'evo-grid' }, svg);
    el('text', { x: L - 8, y: y(s) + 4, class: 'evo-axis', 'text-anchor': 'end' }, svg).textContent = `${s * 100} %`;
  }
  // A la izquierda, encima de la referencia: a la derecha está la etiqueta del último punto
  el('text', { x: L + 6, y: y(0.5) - 6, class: 'evo-ref-label' }, svg).textContent = 'evaluación clásica (50 %)';
  const ticks = Math.min(narrow ? 4 : 5, maxGen);
  for (let i = 0; i <= ticks; i++) {
    const g = Math.round((maxGen * i) / ticks);
    el('text', { x: x(g), y: H - B + 20, class: 'evo-axis', 'text-anchor': 'middle' }, svg).textContent = String(g);
  }
  el('text', { x: W - R, y: H - 4, class: 'evo-axis', 'text-anchor': 'end' }, svg).textContent = 'generación';

  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.gen).toFixed(1)},${y(p.anchorScore).toFixed(1)}`).join('');
  el('path', { d, class: 'evo-line' }, svg);
  el('circle', { cx: x(last.gen), cy: y(last.anchorScore), r: 4, class: 'evo-end' }, svg);
  el('text', { x: x(last.gen) + 8, y: y(last.anchorScore) + 4, class: 'evo-end-label' }, svg).textContent =
    `${Math.round(last.anchorScore * 100)} %`;

  const cross = el('line', { y1: T, y2: H - B, class: 'evo-cross', visibility: 'hidden' }, svg);
  const dot = el('circle', { r: 4, class: 'evo-dot', visibility: 'hidden' }, svg);
  const hit = el('rect', { x: L, y: T, width: W - L - R, height: H - T - B, class: 'evo-hit', tabindex: 0 }, svg);
  host.appendChild(svg);
  const tip = tooltip(host);

  let focus = points.length - 1;
  const show = (i: number) => {
    focus = i;
    const p = points[i];
    for (const n of [cross]) {
      n.setAttribute('x1', String(x(p.gen)));
      n.setAttribute('x2', String(x(p.gen)));
      n.setAttribute('visibility', 'visible');
    }
    dot.setAttribute('cx', String(x(p.gen)));
    dot.setAttribute('cy', String(y(p.anchorScore)));
    dot.setAttribute('visibility', 'visible');
    const scale = host.clientWidth / W;
    tip.show(x(p.gen) * scale, y(p.anchorScore) * scale, [
      [`${(p.anchorScore * 100).toFixed(1).replace('.', ',')} %`, `generación ${p.gen}`],
      [p.material.map((v, k) => `${PIECES[k]} ${v}`).join(' · '), 'material del mejor genoma'],
    ]);
  };
  const hide = () => {
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    tip.hide();
  };
  hit.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const gx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(points[i].gen) - gx) < Math.abs(x(points[best].gen) - gx)) best = i;
    show(best);
  });
  hit.addEventListener('pointerleave', hide);
  hit.addEventListener('focus', () => show(focus));
  hit.addEventListener('blur', hide);
  hit.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(Math.max(0, focus - 1));
    else if (e.key === 'ArrowRight') show(Math.min(points.length - 1, focus + 1));
    else return;
    e.preventDefault();
  });

  host.appendChild(
    table(
      'Mejor genoma de cada generación medido contra la evaluación clásica',
      ['Generación', 'Puntuación', ...PIECES],
      points.map((p) => [String(p.gen), `${(p.anchorScore * 100).toFixed(1).replace('.', ',')} %`, ...p.material.map(String)]),
    ),
  );
}
