// Cazamates: búsqueda por números de prueba. Nodos O (buscamos una jugada que fuerce el mate) y nodos Y
// (el rival tiene que perder contra todas sus defensas); se expande siempre el nodo más barato de demostrar.
import { fmt, t } from '../../i18n';
import type { Script } from '../studio';
import type { PnsChild, PnsData, PnsSnapshot } from '../types';
import { chips, stats } from '../viz';
import { PRESETS } from './presets';

const c = t.explain.engines.pns;
const num = (v: number | null) => (v === null ? '∞' : fmt(v));

function drawTree(snap: PnsSnapshot, narrow: boolean): string {
  const kids = snap.children.slice(0, narrow ? 4 : 6);
  const W = narrow ? 380 : 620;
  const H = 250;
  const rootX = W / 2;
  const colW = W / Math.max(kids.length, 1);
  const tone = (n: { pn: number | null; dn: number | null }) => (n.pn === 0 ? 'proven' : n.dn === 0 ? 'refuted' : '');
  const label = (n: { pn: number | null; dn: number | null }) => `${num(n.pn)}/${num(n.dn)}`;
  let g = '';
  kids.forEach((k: PnsChild, i) => {
    const cx = colW * (i + 0.5);
    const cy = 120;
    const onPath = snap.path[0] === k.san;
    g += `<line class="xp-edge seen ${onPath ? 'path' : ''}" x1="${rootX}" y1="32" x2="${cx}" y2="${cy}" />`;
    const grand = (k.children ?? []).slice(0, 3);
    grand.forEach((gk, j) => {
      const gx = cx + (j - (grand.length - 1) / 2) * Math.min(34, colW / 3.2);
      const gy = 206;
      const gPath = onPath && snap.path[1] === gk.san;
      g += `<line class="xp-edge seen ${gPath ? 'path' : ''}" x1="${cx}" y1="${cy}" x2="${gx}" y2="${gy}" />`;
      g += `<rect class="xp-pn or ${tone(gk)} ${gPath ? 'path' : ''}" x="${gx - 6}" y="${gy - 6}" width="12" height="12" rx="2" />`;
      g += `<text class="xp-mlabel sub" x="${gx}" y="${gy + (j % 2 ? 34 : 21)}">${gk.san}</text>`;
    });
    g += `<circle class="xp-pn and ${tone(k)} ${onPath ? 'path' : ''}" cx="${cx}" cy="${cy}" r="9" />`;
    g += `<text class="xp-mlabel" x="${cx}" y="${cy - 18}">${k.san}</text>`;
    g += `<text class="xp-mstat" x="${cx}" y="${cy + 26}">${label(k)}</text>`;
  });
  g += `<rect class="xp-pn or root ${tone(snap)}" x="${rootX - 11}" y="${21}" width="22" height="22" rx="3" />`;
  g += `<text class="xp-mstat" x="${rootX + 32}" y="36">${label(snap)}</text>`;
  return `<svg class="xp-mcts" viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.treeLabel}">${g}</svg>`;
}

const narrowStage = (stage: HTMLElement) => stage.clientWidth > 0 && stage.clientWidth < 520;

export const script: Script<PnsData> = {
  presets: [PRESETS.mate2, PRESETS.mate3, PRESETS.backrank, PRESETS.italian],
  initial: 0,
  legend: `<span class="xv-key or"><i></i>${t.explain.engines.pns.orKey}</span><span class="xv-key and"><i></i>${t.explain.engines.pns.andKey}</span><span class="xv-key chosen"><i></i>${t.explain.engines.pns.provenKey}</span><span class="xv-key discarded"><i></i>${t.explain.engines.pns.refutedKey}</span>`,
  load: ({ fen, client }) => client.explain<PnsData>('pns', fen, 20000, 7),
  steps: [
    {
      title: c.steps[0],
      narrate: (d) => ({ text: c.andOr(d.snapshots[0].children.length) }),
      render(d, _f, stage) {
        stage.innerHTML =
          `<div class="xv-andor"><div><b class="xv-shape or"></b><p>${c.orText}</p></div><div><b class="xv-shape and"></b><p>${c.andText}</p></div></div>` +
          drawTree({ ...d.snapshots[0], path: [] }, narrowStage(stage));
      },
    },
    {
      title: c.steps[1],
      narrate(d) {
        const best = d.snapshots[0].children[0];
        return { text: c.numbers(best.san, num(best.pn)), mood: 'idea' };
      },
      render(d, _f, stage) {
        const kids = d.snapshots[0].children;
        stage.innerHTML = `<div class="xv-table-wrap"><table class="xv-table"><thead><tr><th>${c.move}</th><th title="${c.pnHelp}">pn</th><th title="${c.dnHelp}">dn</th></tr></thead>
          <tbody>${kids.map((k, i) => `<tr class="${i === 0 ? 'chosen' : ''}"><th>${k.san}</th><td>${num(k.pn)}</td><td>${num(k.dn)}</td></tr>`).join('')}</tbody></table></div>
          <p class="xv-note">${c.numbersNote}</p>`;
      },
    },
    {
      title: c.steps[2],
      frames: (d) => d.snapshots.length,
      narrate(d, f) {
        const s = d.snapshots[f];
        if (s.pn === 0) return { text: c.provenAt(fmt(s.iteration), fmt(s.nodes)), mood: 'wow' };
        if (s.dn === 0) return { text: c.refutedAt(fmt(s.iteration)), mood: 'sad' };
        return { text: c.expandAt(fmt(s.iteration), s.path.join(' ') || '—', num(s.pn), num(s.dn)), mood: 'focus' };
      },
      render(d, f, stage) {
        const s = d.snapshots[f];
        stage.innerHTML =
          drawTree(s, narrowStage(stage)) +
          stats([
            { label: c.iteration, value: fmt(s.iteration) },
            { label: c.nodes, value: fmt(s.nodes) },
            { label: c.rootNumbers, value: `${num(s.pn)} / ${num(s.dn)}` },
          ]);
      },
    },
    {
      title: c.steps[3],
      narrate(d) {
        if (d.result === 'proven') return { text: c.proven(Math.ceil(d.line.length / 2), d.line.map((m) => m.san).join(' ')), mood: 'happy' };
        return { text: c.noMate(d.maxDepth), mood: 'think' };
      },
      render(d, _f, stage) {
        stage.innerHTML =
          d.result === 'proven'
            ? `<p class="xv-caption">${c.lineTitle}</p>${chips(
                d.line.map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m.san}` : m.san)),
                d.line.length - 1,
                'line',
              )}${stats([
                { label: c.mateIn, value: fmt(Math.ceil(d.line.length / 2)), tone: 'chosen' },
                { label: c.iteration, value: fmt(d.iterations) },
                { label: c.nodes, value: fmt(d.nodes) },
              ])}<p class="xv-note">${c.lineNote}</p>`
            : `${stats([
                { label: c.iteration, value: fmt(d.iterations) },
                { label: c.nodes, value: fmt(d.nodes) },
              ])}<p class="xv-note">${c.fallback}</p>`;
      },
      board: (d) => ({
        arrows: d.line
          .filter((_, i) => i % 2 === 0)
          .map((m, i) => ({ uci: m.uci, kind: i === 0 ? ('best' as const) : ('pv' as const) })),
      }),
    },
  ],
};
