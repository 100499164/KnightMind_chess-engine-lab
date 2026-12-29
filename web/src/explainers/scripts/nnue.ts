// NNUE: qué entra en la red, los dos acumuladores, la cifra que sale y lo que aporta cada pieza.
import { fmt, t } from '../../i18n';
import type { Script } from '../studio';
import type { NnueData } from '../types';
import { bars, pawns, pieceAt, squareName, stats } from '../viz';
import { PRESETS } from './presets';

interface Piece {
  sq: number;
  piece: string;
  white: boolean;
  value: number;
}

interface Data {
  net: NnueData;
  pieces: Piece[];
  count: number;
}

const c = t.explain.engines.nnue;
const CLASSIC: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const INPUTS = 768;
const HIDDEN = 256;

const pieceName = (p: Piece) => `${t.explain.pieces[p.piece]} ${squareName(p.sq)}`;
const side = (e: number) => (Math.abs(e) < 30 ? t.explain.level : e > 0 ? t.explain.betterWhite : t.explain.betterBlack);

export const script: Script<Data> = {
  presets: [PRESETS.italian, PRESETS.greek, PRESETS.najdorf, PRESETS.rook],
  initial: 0,
  async load({ fen, client }) {
    const net = await client.explain<NnueData>('nnue', fen);
    const pieces = net.pieces.map((p) => {
      const ch = pieceAt(fen, p.sq);
      const white = ch === ch.toUpperCase();
      return { sq: p.sq, piece: ch.toLowerCase(), white, value: white ? p.delta : -p.delta };
    });
    const count = fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
    return { net, pieces, count };
  },
  steps: [
    {
      title: c.steps[0],
      narrate: (d) => ({ text: c.inputs(d.count, INPUTS) }),
      render(d, _f, stage) {
        stage.innerHTML =
          stats([
            { label: c.active, value: fmt(d.count), note: c.ofInputs(INPUTS) },
            { label: c.perspectives, value: '2', note: c.perspectivesNote },
          ]) + `<p class="xv-note">${c.inputsNote}</p>`;
      },
      board: (d) => ({ heat: d.pieces.map((p) => ({ sq: p.sq, value: p.white ? 0.35 : -0.35 })) }),
    },
    {
      title: c.steps[1],
      narrate(d) {
        const on = (a: number[]) => a.filter((x) => x > 0.01).length;
        return { text: c.accumulators(on(d.net.white), on(d.net.black), HIDDEN), mood: 'focus' };
      },
      render(d, _f, stage) {
        const grid = (a: number[]) => a.map((x) => `<i style="--a:${x}"></i>`).join('');
        stage.innerHTML = `<div class="xp-neurons">
            <figure><figcaption>${c.whiteAcc}</figcaption><div class="xp-grid" data-side="white">${grid(d.net.white)}</div></figure>
            <figure><figcaption>${c.blackAcc}</figcaption><div class="xp-grid" data-side="black">${grid(d.net.black)}</div></figure>
          </div><p class="xv-note">${c.accNote}</p>`;
      },
    },
    {
      title: c.steps[2],
      narrate: (d) => ({ text: c.output(pawns(d.net.eval, true), side(d.net.eval)), mood: 'idea' }),
      render(d, _f, stage) {
        stage.innerHTML = `<div class="xv-result big"><span>${c.netEval}</span><b>${pawns(d.net.eval, true)}</b><small>${side(d.net.eval)}</small></div>
          <p class="xv-note">${c.outputNote}</p>`;
      },
    },
    {
      title: c.steps[3],
      narrate(d) {
        const sorted = [...d.pieces].sort((a, b) => b.value - a.value);
        const top = sorted[0];
        if (!top) return { text: c.noPieces };
        return { text: c.contribution(pieceName(top), fmt(top.value / 100, 1), CLASSIC[top.piece]), mood: 'happy' };
      },
      render(d, _f, stage) {
        const sorted = [...d.pieces].sort((a, b) => b.value - a.value);
        const rows = sorted.slice(0, 5);
        const worst = sorted.at(-1);
        if (worst && !rows.includes(worst)) rows.push(worst);
        const max = Math.max(100, ...rows.map((p) => Math.abs(p.value)));
        stage.innerHTML =
          bars(
            rows.map((p) => ({
              label: `<span class="xp-piece ${p.white ? 'w' : 'b'}">${pieceName(p)}</span>`,
              value: p.value / max,
              text: fmt(p.value / 100, 1),
              tone: p === rows[0] ? 'chosen' : p.value < 0 ? 'discarded' : 'considered',
              note: c.classic(CLASSIC[p.piece]),
            })),
            { diverging: true },
          ) + `<p class="xv-note">${c.contributionNote}</p>`;
      },
      board(d) {
        const max = Math.max(100, ...d.pieces.map((p) => Math.abs(p.value)));
        return { heat: d.pieces.map((p) => ({ sq: p.sq, value: p.value / max, label: fmt(p.value / 100, 1) })) };
      },
    },
  ],
};
