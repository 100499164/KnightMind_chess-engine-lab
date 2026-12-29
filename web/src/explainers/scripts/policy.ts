// Intuición: la red convolucional mira el tablero una vez y reparte la probabilidad entre las jugadas;
// juega la favorita sin buscar nada.
import { fmt, t } from '../../i18n';
import type { Script } from '../studio';
import type { PolicyData } from '../types';
import { bars, meter, pieceAt } from '../viz';
import { PRESETS } from './presets';

const c = t.explain.engines.policy;
const PLANES = 'PNBRQKpnbrqk';

/** Las 12 capas de entrada de la red: un tablero de 0 y 1 por tipo de pieza y color. */
export function planes(fen: string): string {
  return PLANES.split('')
    .map((p) => {
      let cells = '';
      let count = 0;
      for (let r = 7; r >= 0; r--)
        for (let f = 0; f < 8; f++) {
          const on = pieceAt(fen, r * 8 + f) === p;
          count += Number(on);
          cells += `<i${on ? ' class="on"' : ''}></i>`;
        }
      const white = p === p.toUpperCase();
      return `<figure class="xv-plane ${white ? 'w' : 'b'}"><div>${cells}</div>
        <figcaption>${t.explain.pieces[p.toLowerCase()]} <small>${white ? t.explain.white : t.explain.black} · ${count}</small></figcaption></figure>`;
    })
    .join('');
}

export const policyBars = (d: PolicyData, chosen = -1) => {
  const max = d.moves[0]?.p ?? 1;
  return bars(
    d.moves.map((m, i) => ({
      label: m.san,
      value: m.p / max,
      text: `${fmt(m.p * 100, 1)}%`,
      tone: i === chosen ? 'chosen' : chosen >= 0 ? 'discarded' : 'considered',
    })),
  );
};

export const winPct = (d: PolicyData) => ((d.value + 1) / 2) * 100;

export const script: Script<PolicyData> = {
  presets: [PRESETS.start, PRESETS.italian, PRESETS.najdorf, PRESETS.backrank],
  initial: 1,
  load: ({ fen, client }) => client.explain<PolicyData>('policy', fen, 8),
  steps: [
    {
      title: c.steps[0],
      narrate: () => ({ text: c.look, mood: 'focus' }),
      render(_d, _f, stage, ctx) {
        stage.innerHTML = `<div class="xv-planes">${planes(ctx.fen)}</div><p class="xv-note">${c.planesNote}</p>`;
      },
    },
    {
      title: c.steps[1],
      narrate(d) {
        const top5 = d.moves.slice(0, 5).reduce((s, m) => s + m.p, 0);
        return { text: c.spread(d.legal, d.moves[0].san, fmt(d.moves[0].p * 100, 0), fmt(top5 * 100, 0)) };
      },
      render(d, _f, stage) {
        stage.innerHTML = policyBars(d) + `<p class="xv-note">${c.softmax(d.legal)}</p>`;
      },
      board: (d) => ({ arrows: d.moves.slice(0, 5).map((m) => ({ uci: m.uci, kind: 'policy' as const, weight: m.p / d.moves[0].p })) }),
    },
    {
      title: c.steps[2],
      narrate: (d) => ({ text: c.play(d.moves[0].san), mood: 'smug' }),
      render(d, _f, stage) {
        stage.innerHTML = policyBars(d, 0) + `<p class="xv-note">${c.noSearch}</p>`;
      },
      board: (d) => ({ arrows: [{ uci: d.moves[0].uci, kind: 'best' }] }),
    },
    {
      title: c.steps[3],
      narrate: (d) => ({ text: c.value(fmt(winPct(d), 0)) }),
      render(d, _f, stage) {
        stage.innerHTML = meter(winPct(d), c.valueHead) + `<p class="xv-note">${c.valueNote}</p>`;
      },
    },
  ],
};
