// Aleatorio: todas las jugadas legales tienen la misma probabilidad. El dado se tira de verdad y la
// jugada elegida se compara con la mejor según el analizador.
import { fmt, t } from '../../i18n';
import type { LegalMove } from '../../engine/types';
import type { HeatCell } from '../../board/board';
import type { Script } from '../studio';
import { bars, chips, pawns, stats } from '../viz';
import { PRESETS } from './presets';

interface Data {
  moves: LegalMove[];
  pick: number;
  /** Secuencia del dado: índices que se iluminan antes de parar en `pick`. */
  roll: number[];
  best: { san: string; uci: string; score: number } | null;
  /** Evaluación tras la jugada elegida, desde quien la juega. */
  picked: number;
}

const c = t.explain.engines.random;

/** Casillas a las que se puede llegar, con cuántas jugadas llegan a cada una. */
function destinations(d: Data): HeatCell[] {
  const count = new Map<number, number>();
  for (const m of d.moves) count.set(m.to, (count.get(m.to) ?? 0) + 1);
  return [...count].map(([sq, n]) => ({ sq, value: 0.45, label: n > 1 ? String(n) : undefined }));
}
const ROLL = 14;

export const script: Script<Data> = {
  presets: [PRESETS.start, PRESETS.italian, PRESETS.backrank, PRESETS.najdorf],
  initial: 1,
  async load({ fen, rules, client }) {
    const moves = rules.legalMoves();
    const pick = Math.floor(Math.random() * moves.length);
    const roll = Array.from({ length: ROLL - 1 }, () => Math.floor(Math.random() * moves.length));
    roll.push(pick);
    const [now, after] = await Promise.all([
      client.analyze(fen, [], 300, 0),
      client.analyze(fen, [moves[pick].uci], 300, 0),
    ]);
    const picked = after.best ? -after.best.score : 0;
    return { moves, pick, roll, best: now.best ? { san: now.best.san, uci: now.best.uci, score: now.best.score } : null, picked };
  },
  steps: [
    {
      title: c.steps[0],
      narrate: (d) => ({ text: c.all(d.moves.length), mood: 'idle' }),
      render(d, _f, stage) {
        stage.innerHTML = stats([{ label: c.legal, value: fmt(d.moves.length) }]) + chips(d.moves.map((m) => m.san), -1, 'dense');
      },
      board: (d) => ({ heat: destinations(d) }),
    },
    {
      title: c.steps[1],
      narrate: (d) => ({ text: c.same(d.moves.length, fmt(100 / d.moves.length, 1)) }),
      render(d, _f, stage) {
        const p = 1 / d.moves.length;
        stage.innerHTML = `<div class="xv-uniform">${bars(
          d.moves.map((m) => ({ label: m.san, value: 1, text: `${fmt(p * 100, 1)}%`, tone: 'considered' })),
        )}</div>`;
      },
      board: (d) => ({ heat: destinations(d) }),
    },
    {
      title: c.steps[2],
      frames: (d) => d.roll.length,
      narrate: (d, f) =>
        f < d.roll.length - 1
          ? { text: c.rolling, mood: 'focus' }
          : { text: c.landed(d.moves[d.pick].san, d.moves.length), mood: 'happy' },
      render(d, f, stage) {
        const on = d.roll[f];
        const done = f === d.roll.length - 1;
        stage.innerHTML = `<div class="xv-die${done ? ' done' : ''}"><span class="xv-die-face">${d.moves[on].san}</span>
            <small>${done ? c.chosen : c.rollingShort}</small></div>${chips(d.moves.map((m) => m.san), on, 'dense')}`;
      },
      board: (d, f) => ({ arrows: [{ uci: d.moves[d.roll[f]].uci, kind: f === d.roll.length - 1 ? 'best' : 'pv' }] }),
    },
    {
      title: c.steps[3],
      narrate(d) {
        const m = d.moves[d.pick];
        if (!d.best) return { text: c.costUnknown };
        if (d.best.uci === m.uci) return { text: c.lucky(m.san, d.moves.length), mood: 'wow' };
        const loss = d.best.score - d.picked;
        if (loss < 40) return { text: c.harmless(m.san, d.best.san), mood: 'happy' };
        return { text: c.cost(m.san, d.best.san, pawns(loss)), mood: loss > 250 ? 'sad' : 'think' };
      },
      render(d, _f, stage) {
        const m = d.moves[d.pick];
        const best = d.best;
        const spread = Math.max(100, Math.abs(best?.score ?? 0), Math.abs(d.picked));
        stage.innerHTML =
          (best
            ? bars(
                [
                  { label: best.san, value: best.score / spread, text: pawns(best.score, true), tone: 'chosen', note: c.bestNote },
                  { label: m.san, value: d.picked / spread, text: pawns(d.picked, true), tone: best.uci === m.uci ? 'chosen' : 'discarded', note: c.pickedNote },
                ],
                { diverging: true },
              )
            : '') + `<p class="xv-note">${c.costNote}</p>`;
      },
      board: (d) => ({
        arrows: [
          ...(d.best && d.best.uci !== d.moves[d.pick].uci ? [{ uci: d.best.uci, kind: 'best' as const }] : []),
          { uci: d.moves[d.pick].uci, kind: d.best?.uci === d.moves[d.pick].uci ? ('best' as const) : ('hint' as const) },
        ],
      }),
    },
  ],
};
