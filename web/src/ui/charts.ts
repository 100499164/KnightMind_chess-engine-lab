// Gráficas de las páginas editoriales. Una sola serie por gráfica (color de acento), etiquetas
// directas, tooltip al pasar el ratón o al enfocar con el teclado, y una tabla con los mismos datos
// para quien no vea la gráfica.
import { metaFor } from '../engine/meta';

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
  for (const e of sorted) {
    const li = document.createElement('li');
    li.className = 'ladder-row';
    li.tabIndex = 0;
    li.style.setProperty('--engine-accent', metaFor(e.id).accent);
    const name = document.createElement('a');
    name.className = 'ladder-name serif';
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
  }
  host.appendChild(list);
  host.appendChild(
    table(
      'Elo relativo de cada motor en el torneo',
      ['Motor', 'Elo', 'Puntos', 'Partidas'],
      sorted.map((e) => [e.name, String(e.elo), String(e.points).replace('.', ','), String(e.games)]),
    ),
  );
}
