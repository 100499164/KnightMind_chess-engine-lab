// Evolutivo: la evaluación es una suma de términos cuyos pesos no escribió nadie, los encontró un
// algoritmo genético. Busca con el mismo alfa-beta que el motor clásico.
import { fmt, t } from '../../i18n';
import evolution from '../../data/evolution.json';
import type { Script } from '../studio';
import type { EvolvedData } from '../types';
import { meter, pairedBars, pawns, pieceAt, stats, waterfall } from '../viz';
import { PRESETS } from './presets';

const c = t.explain.engines.evolved;
const MAX_PHASE = 24;

/** Valor relativo al peón: así se comparan dos juegos de pesos con escalas distintas. */
const ratio = (v: number, pawn: number) => v / pawn;

function biggestShift(d: EvolvedData, endgame: boolean) {
  const key = endgame ? 'eg' : 'mg';
  const ePawn = d.evolved[0][key];
  const cPawn = d.classic[0][key];
  let best = { piece: 'n', evolved: 0, classic: 0, diff: 0 };
  for (let i = 1; i < d.evolved.length; i++) {
    const e = ratio(d.evolved[i][key], ePawn);
    const cl = ratio(d.classic[i][key], cPawn);
    const diff = Math.abs(e - cl) / cl;
    if (diff > best.diff) best = { piece: d.evolved[i].piece, evolved: e, classic: cl, diff };
  }
  return best;
}

export const script: Script<EvolvedData> = {
  presets: [PRESETS.italian, PRESETS.najdorf, PRESETS.rook, PRESETS.greek],
  initial: 0,
  load: ({ fen, client }) => client.explain<EvolvedData>('evolved', fen),
  steps: [
    {
      title: c.steps[0],
      narrate(d) {
        const moving = d.terms.filter((x) => Math.abs(x.value) >= 5).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
        const top = moving[0];
        return {
          text: top ? c.sum(pawns(d.eval, true), c.terms[top.id], pawns(top.value, true)) : c.sumLevel(pawns(d.eval, true)),
          mood: 'focus',
        };
      },
      render(d, _f, stage) {
        stage.innerHTML =
          waterfall(
            d.terms.map((x) => ({ label: c.terms[x.id], value: x.value, text: pawns(x.value, true) })),
            c.total,
            pawns(d.eval, true),
          ) + `<p class="xv-note">${c.sumNote}</p>`;
      },
    },
    {
      title: c.steps[1],
      narrate(d) {
        const s = biggestShift(d, d.phase < MAX_PHASE / 2);
        return { text: c.weights(t.explain.pieces[s.piece], fmt(s.evolved, 1), fmt(s.classic, 1)), mood: 'idea' };
      },
      render(d, _f, stage) {
        const endgame = d.phase < MAX_PHASE / 2;
        const key = endgame ? 'eg' : 'mg';
        const ePawn = d.evolved[0][key];
        const cPawn = d.classic[0][key];
        const rows = d.evolved.slice(1).map((e, i) => {
          const cl = d.classic[i + 1];
          return { label: t.explain.pieces[e.piece], a: ratio(e[key], ePawn) / 12, b: ratio(cl[key], cPawn) / 12, aText: fmt(ratio(e[key], ePawn), 1), bText: fmt(ratio(cl[key], cPawn), 1) };
        });
        stage.innerHTML =
          `<p class="xv-caption">${endgame ? c.weightsEg : c.weightsMg}</p>` +
          pairedBars(rows, [c.evolvedName, c.classicName]) +
          `<p class="xv-note">${c.weightsNote}</p>`;
      },
      // Cada pieza del tablero, teñida según cuánto la revalorizó la evolución frente al valor escrito a mano
      board(d, _f, ctx) {
        const key = d.phase < MAX_PHASE / 2 ? 'eg' : 'mg';
        const heat = [];
        for (let sq = 0; sq < 64; sq++) {
          const p = pieceAt(ctx.fen, sq).toLowerCase();
          const i = 'pnbrq'.indexOf(p);
          if (!p || i <= 0) continue;
          const e = ratio(d.evolved[i][key], d.evolved[0][key]);
          const cl = ratio(d.classic[i][key], d.classic[0][key]);
          heat.push({ sq, value: Math.max(-1, Math.min(1, (e - cl) / cl / 0.4)), label: fmt(e, 1) });
        }
        return { heat };
      },
    },
    {
      title: c.steps[2],
      narrate: () => {
        const g = evolution.generations;
        return { text: c.found(g.at(-1)!.gen, fmt(g[0].anchorScore * 100, 0), fmt(g.at(-1)!.anchorScore * 100, 0)), mood: 'happy' };
      },
      render(_d, _f, stage) {
        const g = evolution.generations;
        const s = evolution.settings;
        stage.innerHTML =
          stats([
            { label: c.population, value: fmt(s.population) },
            { label: c.generations, value: fmt(g.at(-1)!.gen) },
            { label: c.scoreFrom, value: `${fmt(g[0].anchorScore * 100, 0)}%` },
            { label: c.scoreTo, value: `${fmt(g.at(-1)!.anchorScore * 100, 0)}%`, tone: 'chosen' },
          ]) + `<ol class="xv-cycle">${c.cycle.map((x) => `<li>${x}</li>`).join('')}</ol><p class="xv-note">${c.foundNote}</p>`;
      },
    },
    {
      title: c.steps[3],
      narrate: (d) => ({ text: c.phase(d.phase, fmt((d.phase / MAX_PHASE) * 100, 0)) }),
      render(d, _f, stage) {
        const mg = (d.phase / MAX_PHASE) * 100;
        stage.innerHTML = `<figure class="xv-meter phase"><div class="xv-meter-track" role="meter" aria-valuemin="0" aria-valuemax="${MAX_PHASE}" aria-valuenow="${d.phase}" aria-label="${c.phaseLabel}">
            <i style="width:${mg}%"></i></div><figcaption><span>${c.middlegame} ${fmt(mg, 0)}%</span><span>${c.phaseLabel}</span><span>${fmt(100 - mg, 0)}% ${c.endgame}</span></figcaption></figure>
          ${meter(50 + Math.max(-50, Math.min(50, d.eval / 20)), c.evalMeter)}
          <p class="xv-note">${c.searchNote}</p>`;
      },
    },
  ],
};
