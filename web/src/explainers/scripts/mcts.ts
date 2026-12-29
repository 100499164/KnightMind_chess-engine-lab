// MCTS: las cuatro fases de una iteración sobre una foto del árbol y, al final, cómo convergen las visitas.
import { fmt, t } from '../../i18n';
import type { Script } from '../studio';
import type { MctsData, MctsSnapshot } from '../types';
import { chips, legend, lineChart, type Series } from '../viz';
import { PRESETS } from './presets';

interface Data {
  mcts: MctsData;
  /** Foto con la que se explican las fases: la primera con algo de árbol. */
  focus: number;
  /** Las tres jugadas más visitadas al final: las series de la gráfica. */
  leaders: string[];
  legal: number;
}

type Phase = 'select' | 'expand' | 'simulate' | 'backprop' | 'none';

const c = t.explain.engines.mcts;
const ITERATIONS = 2000;

function drawTree(snap: MctsSnapshot, phase: Phase, narrow: boolean): string {
  const total = Math.max(1, snap.iteration);
  const kids = snap.children.filter((k) => k.visits > 0).slice(0, narrow ? 4 : 7);
  const W = narrow ? 380 : 620;
  const H = 280;
  const rootX = W / 2;
  const colW = W / Math.max(kids.length, 1);
  const thick = (v: number) => 1 + 14 * Math.sqrt(v / total);
  const path = phase === 'none' ? [] : snap.last.path;
  const lit = phase === 'select' || phase === 'backprop';
  let g = '';
  kids.forEach((k, i) => {
    const cx = colW * (i + 0.5);
    const cy = 128;
    const onPath = lit && path[0] === k.san;
    const isNew = phase === 'expand' && path.length === 0 && snap.last.expanded === k.san;
    g += `<path class="xp-branch${onPath ? ' path' : ''}${isNew ? ' new' : ''}" d="M${rootX},34 C${rootX},84 ${cx},74 ${cx},${cy}" stroke-width="${thick(k.visits)}" />`;
    const grand = (k.children ?? []).slice(0, 3);
    grand.forEach((gk, j) => {
      const gx = cx + (j - (grand.length - 1) / 2) * Math.min(26, colW / 3.2);
      const gy = 232;
      const gPath = lit && path[0] === k.san && path[1] === gk.san;
      g += `<path class="xp-branch sub${gPath ? ' path' : ''}" d="M${cx},${cy} L${gx},${gy}" stroke-width="${thick(gk.visits)}" />`;
      g += `<circle class="xp-mnode sub${gPath ? ' path' : ''}" cx="${gx}" cy="${gy}" r="${3 + 6 * Math.sqrt(gk.visits / total)}" />`;
      g += `<text class="xp-mlabel sub" x="${gx}" y="${gy + (j % 2 ? 36 : 22)}">${gk.san}</text>`;
    });
    g += `<circle class="xp-mnode${onPath ? ' path' : ''}${isNew ? ' new' : ''}" cx="${cx}" cy="${cy}" r="${4 + 10 * Math.sqrt(k.visits / total)}" />`;
    g += `<text class="xp-mlabel" x="${cx}" y="${cy - 22}">${k.san}</text>`;
    g += `<text class="xp-mstat" x="${cx}" y="${cy + 32}">${fmt(k.visits)} · ${fmt(k.q * 100, 0)}%</text>`;
  });
  g += `<circle class="xp-mnode root${lit ? ' path' : ''}" cx="${rootX}" cy="28" r="10" />`;
  return `<svg class="xp-mcts" viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.treeLabel}">${g}</svg>
    <p class="xv-note">${c.treeNote}</p>`;
}

const narrowStage = (stage: HTMLElement) => stage.clientWidth > 0 && stage.clientWidth < 520;

/** Parte de las iteraciones que han pasado por una jugada de la raíz. */
function share(snap: MctsSnapshot, san: string): number {
  return (snap.children.find((k) => k.san === san)?.visits ?? 0) / Math.max(1, snap.iteration);
}

export const script: Script<Data> = {
  presets: [PRESETS.italian, PRESETS.start, PRESETS.backrank, PRESETS.najdorf],
  initial: 0,
  async load({ fen, client, rules }) {
    const mcts = await client.explain<MctsData>('mcts', fen, ITERATIONS);
    const focus = Math.max(0, mcts.snapshots.findIndex((s) => s.iteration >= 100));
    const leaders = mcts.snapshots.at(-1)!.children.slice(0, 3).map((k) => k.san);
    return { mcts, focus, leaders, legal: rules.legalMoves().length };
  },
  steps: [
    {
      title: c.steps[0],
      narrate(d) {
        const s = d.mcts.snapshots[d.focus];
        return { text: c.select(fmt(s.iteration), s.last.path.join(' → ') || c.rootOnly), mood: 'focus' };
      },
      render(d, _f, stage) {
        const s = d.mcts.snapshots[d.focus];
        stage.innerHTML = drawTree(s, 'select', narrowStage(stage)) + `<p class="xv-caption">${c.ucb}</p>`;
      },
      board: (d) => {
        const s = d.mcts.snapshots[d.focus];
        const first = s.children.find((k) => k.san === s.last.path[0]);
        return { arrows: first ? [{ uci: first.uci, kind: 'pv' }] : [] };
      },
    },
    {
      title: c.steps[1],
      narrate(d) {
        const s = d.mcts.snapshots[d.focus];
        return { text: s.last.expanded ? c.expand(s.last.expanded) : c.terminal };
      },
      render(d, _f, stage) {
        const s = d.mcts.snapshots[d.focus];
        stage.innerHTML =
          drawTree(s, 'expand', narrowStage(stage)) +
          chips([...s.last.path, s.last.expanded ? `+ ${s.last.expanded}` : '—'], s.last.path.length, 'line');
      },
    },
    {
      title: c.steps[2],
      narrate(d) {
        const s = d.mcts.snapshots[d.focus];
        return { text: c.simulate(s.last.rollout.join(' ') || '—', fmt(s.last.result * 100, 0)), mood: 'think' };
      },
      render(d, _f, stage) {
        const s = d.mcts.snapshots[d.focus];
        stage.innerHTML = `${chips([...s.last.path, s.last.expanded, ...s.last.rollout.map((m) => `🎲 ${m}`)].filter(Boolean), -1, 'line')}
          <div class="xv-result"><span>${c.resultFor}</span><b>${fmt(s.last.result * 100, 0)}%</b></div>
          <p class="xv-note">${c.simNote}</p>`;
      },
    },
    {
      title: c.steps[3],
      narrate: () => ({ text: c.backprop, mood: 'idea' }),
      render(d, _f, stage) {
        const s = d.mcts.snapshots[d.focus];
        stage.innerHTML = drawTree(s, 'backprop', narrowStage(stage)) + `<p class="xv-caption">${c.flip}</p>`;
      },
    },
    {
      title: c.steps[4],
      frames: (d) => d.mcts.snapshots.length,
      narrate(d, f) {
        const s = d.mcts.snapshots[f];
        const top = s.children[0];
        const pct = share(s, top.san);
        const end = f === d.mcts.snapshots.length - 1;
        return {
          text: !end ? c.growing(fmt(s.iteration), fmt(s.nodes)) : (pct >= 0.2 ? c.converged : c.slow)(fmt(s.iteration), top.san, fmt(pct * 100, 0)),
          mood: f === d.mcts.snapshots.length - 1 ? 'happy' : 'focus',
        };
      },
      render(d, f, stage) {
        const snaps = d.mcts.snapshots;
        const cls = ['s1', 's2', 's3'] as const;
        const series: Series[] = d.leaders.map((san, i) => ({ label: san, cls: cls[i], values: snaps.map((s) => share(s, san)) }));
        stage.innerHTML =
          `<p class="xv-caption">${c.chartTitle}</p>` +
          legend(series.map((x) => [x.cls, x.label])) +
          lineChart(
            snaps.map((s) => s.iteration),
            series,
            { upTo: f, yLabel: c.chartTitle, xLabel: c.iterationsAxis, yMax: Math.max(...series.flatMap((x) => x.values)) },
          ) +
          `<p class="xv-note">${c.chartNote(d.legal)}</p><p class="xv-count"><b>${fmt(snaps[f].iteration)}</b> ${t.explain.iterations(snaps[f].iteration)} · ${fmt(snaps[f].nodes)} ${t.explain.nodes}</p>`;
      },
      board(d, f) {
        const s = d.mcts.snapshots[f];
        const max = s.children[0]?.visits || 1;
        return { arrows: s.children.slice(0, 4).filter((k) => k.visits > 0).map((k) => ({ uci: k.uci, kind: 'policy' as const, weight: k.visits / max })) };
      },
    },
  ],
};
