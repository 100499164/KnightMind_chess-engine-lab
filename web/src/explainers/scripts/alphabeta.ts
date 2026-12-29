// Alfa-Beta: el mismo árbol que minimax recorrido con la ventana (α, β); cuando una línea ya no puede
// cambiar el resultado, sus hermanas se podan. El orden de las jugadas decide cuánto se poda.
import { fmt, t } from '../../i18n';
import type { Script, StudioContext } from '../studio';
import type { TreeData } from '../types';
import { bars, MATE, pawns, stats } from '../viz';
import { PRESETS } from './presets';
import { doneAt, lineTo, nodeValue, principal, renderTree, rootChild } from './tree';

interface Data {
  tree: TreeData;
  events: { kind: 'visit' | 'prune'; nodes: number[] }[];
  done: number[];
}

const c = t.explain.engines.alphabeta;

const bound = (v: number) => (v <= -MATE ? '−∞' : v >= MATE ? '+∞' : pawns(v));
const uciOf = (ctx: StudioContext, san: string) => ctx.rules.legalMoves().find((m) => m.san === san)?.uci;

export const script: Script<Data> = {
  presets: [PRESETS.italian, PRESETS.start, PRESETS.backrank, PRESETS.najdorf],
  initial: 0,
  async load({ fen, client }) {
    const tree = await client.explain<TreeData>('alphabeta', fen, 3, 3);
    // Línea de tiempo: en cada paso se visita un nodo o se podan los hermanos restantes
    const events = Array.from({ length: tree.steps }, () => ({ kind: 'visit' as 'visit' | 'prune', nodes: [] as number[] }));
    for (const n of tree.nodes) {
      if (n.visit < 0) continue;
      if (n.pruned) events[n.visit].kind = 'prune';
      events[n.visit].nodes.push(n.id);
    }
    return { tree, events, done: doneAt(tree) };
  },
  steps: [
    {
      title: c.steps[0],
      narrate: () => ({ text: c.window }),
      render(d, _f, stage) {
        renderTree(
          stage,
          d.tree,
          (n) => ({ classes: [n.id === 0 ? 'current' : 'unseen'], value: n.id === 0 ? '(−∞, +∞)' : null }),
          0,
          stats([
            { label: 'α', value: '−∞', note: c.alphaNote },
            { label: 'β', value: '+∞', note: c.betaNote },
          ]),
        );
      },
    },
    {
      title: c.steps[1],
      frames: (d) => d.tree.steps,
      narrate(d, s) {
        const ev = d.events[s];
        const nodes = d.tree.nodes;
        if (s === 0) return { text: c.rootStart };
        if (ev?.kind === 'prune') {
          const parent = nodes[nodes[ev.nodes[0]].parent];
          const names = ev.nodes.map((id) => nodes[id].san).join(', ');
          return { text: parent.depth % 2 === 0 ? c.pruneMax(names) : c.pruneMin(names), mood: 'idea' };
        }
        const n = nodes[ev.nodes[0]];
        const line = lineTo(d.tree, n.id).join(' ');
        return { text: n.leaf ? c.leaf(line, pawns(n.value, true)) : c.enter(line, bound(n.alpha), bound(n.beta)), mood: 'focus' };
      },
      render(d, s, stage) {
        const ev = d.events[s];
        const nodes = d.tree.nodes;
        const current = ev?.kind === 'visit' ? ev.nodes[0] : -1;
        const path = new Set<number>();
        for (let x = current; x >= 0; x = nodes[x].parent) path.add(x);
        const visited = nodes.filter((n) => !n.pruned && n.visit >= 0 && n.visit <= s).length;
        const pruned = nodes.filter((n) => n.pruned && n.visit <= s).length;
        renderTree(
          stage,
          d.tree,
          (n) => {
            const seen = n.visit >= 0 && n.visit <= s;
            return {
              classes: [
                n.pruned ? 'pruned' : '',
                seen ? 'seen' : 'unseen',
                path.has(n.id) ? 'path' : '',
                n.id === current ? 'current' : '',
                ev?.kind === 'prune' && ev.nodes.includes(n.id) ? 'cut' : '',
              ],
              value: seen && !n.pruned && d.done[n.id] <= s ? nodeValue(n) : null,
            };
          },
          current >= 0 ? current : (ev?.nodes[0] ?? 0),
          stats([
            { label: c.visited, value: `${visited}`, note: c.of(d.tree.alphaBetaNodes) },
            { label: c.pruned, value: `${pruned}` },
          ]),
        );
      },
      board(d, s, ctx) {
        const ev = d.events[s];
        const root = ev && ev.nodes[0] > 0 ? rootChild(d.tree, ev.nodes[0]) : null;
        const uci = root && uciOf(ctx, root.san);
        return { arrows: uci ? [{ uci, kind: 'pv' }] : [] };
      },
    },
    {
      title: c.steps[2],
      narrate: (d) => ({ text: c.order(d.tree.alphaBetaNodes, d.tree.otherOrderNodes, d.tree.minimaxNodes), mood: 'idea' }),
      render(d, _f, stage) {
        const max = d.tree.minimaxNodes;
        stage.innerHTML =
          bars([
            { label: c.minimax, value: 1, text: fmt(max), tone: 'discarded', note: c.minimaxNote },
            { label: c.worst, value: d.tree.otherOrderNodes / max, text: fmt(d.tree.otherOrderNodes), tone: 'considered', note: c.worstNote },
            { label: c.best, value: d.tree.alphaBetaNodes / max, text: fmt(d.tree.alphaBetaNodes), tone: 'chosen', note: c.bestNote },
          ]) + `<p class="xv-note">${c.orderNote}</p>`;
      },
    },
    {
      title: c.steps[3],
      narrate(d) {
        const pv = principal(d.tree).slice(1).map((id) => d.tree.nodes[id].san).join(' ');
        const saved = Math.round((1 - d.tree.alphaBetaNodes / d.tree.minimaxNodes) * 100);
        return { text: c.result(pawns(d.tree.value, true), pv, saved), mood: 'happy' };
      },
      render(d, _f, stage) {
        const pv = new Set(principal(d.tree));
        renderTree(
          stage,
          d.tree,
          (n) => ({ classes: [n.pruned ? 'pruned' : '', 'seen', pv.has(n.id) ? 'pv' : ''], value: n.pruned ? null : nodeValue(n) }),
          principal(d.tree).at(-1)!,
        );
      },
      board(d, _f, ctx) {
        const first = principal(d.tree)[1];
        const uci = first !== undefined ? uciOf(ctx, d.tree.nodes[first].san) : undefined;
        return { arrows: uci ? [{ uci, kind: 'best' }] : [] };
      },
    },
  ],
};
