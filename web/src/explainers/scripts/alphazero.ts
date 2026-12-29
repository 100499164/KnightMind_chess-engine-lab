// AlphaZero-lite: la política propone, PUCT reparte las simulaciones (Q + U), la red de valor sustituye a
// la simulación y al final juega la jugada más visitada.
import { fmt, t } from '../../i18n';
import type { Script } from '../studio';
import type { PuctChild, PuctData, PuctSnapshot } from '../types';
import { bars, chips, meter, pairedBars, stats } from '../viz';
import { PRESETS } from './presets';

const c = t.explain.engines.alphazero;
const SIMULATIONS = 160;

const last = (d: PuctData) => d.snapshots.at(-1)!;
const visitsOf = (s: PuctSnapshot) => s.children.reduce((sum, k) => sum + k.visits, 0);
const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), 2);
/** La que PUCT elegiría ahora mismo: la de mayor Q + U. */
const nextPick = (s: PuctSnapshot): PuctChild => s.children.reduce((a, b) => (b.q + b.u > a.q + a.u ? b : a));

export const script: Script<PuctData> = {
  presets: [PRESETS.italian, PRESETS.start, PRESETS.najdorf, PRESETS.backrank],
  initial: 0,
  load: ({ fen, client }) => client.explain<PuctData>('puct', fen, SIMULATIONS),
  steps: [
    {
      title: c.steps[0],
      narrate(d) {
        const kids = [...d.snapshots[0].children].sort((a, b) => b.prior - a.prior);
        return { text: c.priors(d.legal, kids[0].san, fmt(kids[0].prior * 100, 0)) };
      },
      render(d, _f, stage) {
        const kids = [...d.snapshots[0].children].sort((a, b) => b.prior - a.prior);
        const max = kids[0].prior;
        stage.innerHTML =
          bars(kids.map((k) => ({ label: k.san, value: k.prior / max, text: `${fmt(k.prior * 100, 1)}%`, tone: 'considered' as const }))) +
          `<p class="xv-note">${c.priorsNote}</p>`;
      },
      board(d) {
        const kids = [...d.snapshots[0].children].sort((a, b) => b.prior - a.prior).slice(0, 5);
        return { arrows: kids.map((k) => ({ uci: k.uci, kind: 'policy' as const, weight: k.prior / kids[0].prior })) };
      },
    },
    {
      title: c.steps[1],
      frames: (d) => d.snapshots.length,
      narrate(d, f) {
        const s = d.snapshots[f];
        const k = nextPick(s);
        return { text: c.puct(fmt(s.simulation), k.san, signed(k.q), fmt(k.u, 2)), mood: 'focus' };
      },
      render(d, f, stage) {
        const s = d.snapshots[f];
        const pick = nextPick(s);
        const rows = s.children
          .map(
            (k) => `<tr class="${k === pick ? 'chosen' : ''}"><th>${k.san}</th><td>${fmt(k.prior * 100, 1)}%</td><td>${fmt(k.visits)}</td>
              <td>${signed(k.q)}</td><td>${fmt(k.u, 2)}</td><td><b>${signed(k.q + k.u)}</b></td></tr>`,
          )
          .join('');
        stage.innerHTML = `<p class="xv-count"><b>${fmt(s.simulation)}</b> ${c.simulations(s.simulation)}</p>
          <div class="xv-table-wrap"><table class="xv-table"><thead><tr><th>${c.move}</th><th>${c.prior}</th><th>${c.visits}</th>
          <th title="${c.qHelp}">Q</th><th title="${c.uHelp}">U</th><th>Q + U</th></tr></thead><tbody>${rows}</tbody></table></div>
          <p class="xv-note">${c.formula(fmt(d.cpuct, 1))}</p>`;
      },
      board(d, f) {
        const s = d.snapshots[f];
        return { arrows: [{ uci: nextPick(s).uci, kind: 'pv' }] };
      },
    },
    {
      title: c.steps[2],
      narrate(d) {
        const s = last(d);
        return { text: c.value(s.path.join(' '), fmt(((s.leafValue + 1) / 2) * 100, 0)), mood: 'idea' };
      },
      render(d, _f, stage) {
        const s = last(d);
        const white = d.side === 'white' ? (d.value + 1) / 2 : (1 - d.value) / 2;
        stage.innerHTML = `<p class="xv-caption">${c.lastPath}</p>${chips(s.path, s.path.length - 1, 'line')}
          ${stats([
            { label: c.leaf, value: `${fmt(((s.leafValue + 1) / 2) * 100, 0)}%`, note: c.leafNote },
            { label: c.nodes, value: fmt(s.nodes) },
          ])}
          ${meter(white * 100, c.rootValue)}
          <p class="xv-note">${c.valueNote}</p>`;
      },
    },
    {
      title: c.steps[3],
      narrate(d) {
        const s = last(d);
        const top = s.children[0];
        const total = visitsOf(s) || 1;
        return { text: c.visitsWin(fmt(s.simulation), top.san, fmt((top.visits / total) * 100, 0), fmt(top.prior * 100, 0)), mood: 'happy' };
      },
      render(d, _f, stage) {
        const s = last(d);
        const total = visitsOf(s) || 1;
        stage.innerHTML =
          pairedBars(
            s.children.slice(0, 6).map((k, i) => ({
              label: k.san,
              a: k.prior,
              b: k.visits / total,
              aText: `${fmt(k.prior * 100, 0)}%`,
              bText: `${fmt((k.visits / total) * 100, 0)}%`,
              tone: i === 0 ? ('chosen' as const) : ('considered' as const),
            })),
            [c.prior, c.visits],
          ) + `<p class="xv-note">${c.visitsNote}</p>`;
      },
      board: (d) => ({ arrows: [{ uci: last(d).children[0].uci, kind: 'best' }] }),
    },
  ],
};
