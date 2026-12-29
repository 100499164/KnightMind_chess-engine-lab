// Codicioso: cuenta el material que queda tras cada jugada y se queda con la mayor. Lo que no mira es la
// respuesta del rival, y el último paso enseña justo eso.
import { fmt, t } from '../../i18n';
import type { Script } from '../studio';
import type { GreedyData, GreedyMove } from '../types';
import { bars, MATE, pawns, stats } from '../viz';
import { PRESETS } from './presets';

const c = t.explain.engines.greedy;
const TOP = 8;

const gain = (d: GreedyData, m: GreedyMove) => (m.mate ? MATE : m.score - d.before);
const gainText = (d: GreedyData, m: GreedyMove) => (m.mate ? c.mate : pawns(m.score - d.before, true));
const piece = (p: string | null) => (p ? t.explain.pieces[p].toLowerCase() : '');

export const script: Script<GreedyData> = {
  presets: [PRESETS.bait, PRESETS.hanging, PRESETS.italian, PRESETS.backrank],
  initial: 0,
  load: ({ fen, client }) => client.explain<GreedyData>('greedy', fen),
  steps: [
    {
      title: c.steps[0],
      narrate(d) {
        const caps = d.moves.filter((m) => m.captured).length;
        return { text: c.options(d.legal, caps) };
      },
      render(d, _f, stage) {
        const caps = d.moves.filter((m) => m.captured);
        stage.innerHTML =
          stats([
            { label: c.legal, value: fmt(d.legal) },
            { label: c.captures, value: fmt(caps.length) },
            { label: c.balance, value: pawns(d.before, true), note: c.balanceNote },
          ]) +
          (caps.length
            ? `<p class="xv-caption">${c.capturesList}</p><ol class="xv-chips">${caps.map((m) => `<li>${m.san} <small>${piece(m.captured)}</small></li>`).join('')}</ol>`
            : `<p class="xv-note">${c.noCaptures}</p>`);
      },
      board: (d) => ({ arrows: d.moves.filter((m) => m.captured).map((m) => ({ uci: m.uci, kind: 'pv' as const })) }),
    },
    {
      title: c.steps[1],
      narrate(d) {
        const top = d.moves[0];
        if (top.mate) return { text: c.scoreMate(top.san), mood: 'wow' };
        const g = top.score - d.before;
        return { text: g > 0 ? c.scoreGain(top.san, pawns(g, true)) : c.scoreFlat(d.ties), mood: 'focus' };
      },
      render(d, _f, stage) {
        const rows = d.moves.slice(0, TOP);
        const max = Math.max(100, ...rows.map((m) => Math.min(Math.abs(gain(d, m)), 1000)));
        stage.innerHTML =
          bars(
            rows.map((m) => ({
              label: m.san,
              value: m.mate ? 1 : (m.score - d.before) / max,
              text: gainText(d, m),
              tone: 'considered',
              note: m.captured ? c.takes(piece(m.captured)) : undefined,
            })),
            { diverging: true },
          ) + (d.moves.length > TOP ? `<p class="xv-note">${c.more(d.moves.length - TOP)}</p>` : '');
      },
      board: (d) => {
        const max = Math.max(1, ...d.moves.slice(0, 3).map((m) => Math.abs(gain(d, m))));
        return { arrows: d.moves.slice(0, 3).map((m) => ({ uci: m.uci, kind: 'policy' as const, weight: Math.max(0.3, Math.abs(gain(d, m)) / max) })) };
      },
    },
    {
      title: c.steps[2],
      narrate(d) {
        const top = d.moves[0];
        return { text: d.ties > 1 ? c.pickTie(top.san, d.ties) : c.pick(top.san), mood: 'smug' };
      },
      render(d, _f, stage) {
        const rows = d.moves.slice(0, Math.max(3, Math.min(d.ties, 6)));
        const max = Math.max(100, ...rows.map((m) => Math.min(Math.abs(gain(d, m)), 1000)));
        stage.innerHTML =
          bars(
            rows.map((m, i) => ({
              label: m.san,
              value: m.mate ? 1 : (m.score - d.before) / max,
              text: gainText(d, m),
              tone: i === 0 ? 'chosen' : m.score === d.moves[0].score ? 'considered' : 'discarded',
            })),
            { diverging: true },
          ) + `<p class="xv-note">${c.noise}</p>`;
      },
      board: (d) => ({ arrows: [{ uci: d.moves[0].uci, kind: 'best' }] }),
    },
    {
      title: c.steps[3],
      narrate(d) {
        const top = d.moves[0];
        if (top.mate) return { text: c.blindMate(top.san), mood: 'happy' };
        if (top.matedAfter) return { text: c.blindMated(top.san, top.reply!), mood: 'sad' };
        const drop = top.score - top.net;
        if (drop >= 150) return { text: c.blind(top.san, top.reply!, pawns(top.score - d.before, true), pawns(top.net - d.before, true)), mood: 'sad' };
        return { text: c.safe(top.san), mood: 'happy' };
      },
      render(d, _f, stage) {
        const top = d.moves[0];
        // Las jugadas que el codicioso puntúa mejor, con lo que cree y lo que queda tras la respuesta
        const eventful = d.moves.filter((m) => m.captured || m.mate || m.score !== m.net);
        const rows = [top, ...eventful.filter((m) => m !== top)].slice(0, 3);
        const real = (m: GreedyMove) => (m.mate ? MATE : m.matedAfter ? -MATE : m.net - d.before);
        const max = Math.max(100, ...rows.flatMap((m) => [Math.min(Math.abs(gain(d, m)), 1000), Math.min(Math.abs(real(m)), 1000)]));
        const clamp = (v: number) => Math.max(-1, Math.min(1, v / max));
        stage.innerHTML = `
          <div class="xv-versus">
            <div><span>${c.thinks}</span><b>${gainText(d, top)}</b><small>${top.san}</small></div>
            <div class="${top.score - top.net >= 150 || top.matedAfter ? 'bad' : 'ok'}"><span>${c.reality}</span>
              <b>${top.mate ? c.mate : top.matedAfter ? c.mated : pawns(top.net - d.before, true)}</b>
              <small>${top.reply ? `${top.san} ${top.reply}` : top.san}</small></div>
          </div>
          ${bars(
            rows.flatMap((m, i) => [
              { label: m.san, value: m.mate ? 1 : clamp(gain(d, m)), text: gainText(d, m), tone: i === 0 ? ('chosen' as const) : ('considered' as const), note: c.thinksShort },
              {
                label: m.reply ? `↳ ${m.reply}` : '↳',
                value: clamp(real(m)),
                text: m.mate ? c.mate : m.matedAfter ? c.mated : pawns(m.net - d.before, true),
                tone: 'discarded' as const,
                note: c.afterReply,
              },
            ]),
            { diverging: true },
          )}`;
      },
      board(d, _f, ctx) {
        const top = d.moves[0];
        const arrows: { uci: string; kind: 'best' | 'hint' }[] = [{ uci: top.uci, kind: 'best' }];
        if (top.reply) {
          // La respuesta se busca en la posición tras la jugada del codicioso
          ctx.rules.play(top.uci);
          const reply = ctx.rules.legalMoves().find((m) => m.san === top.reply);
          ctx.rules.undo();
          if (reply) arrows.push({ uci: reply.uci, kind: 'hint' });
        }
        return { arrows };
      },
    },
  ],
};
