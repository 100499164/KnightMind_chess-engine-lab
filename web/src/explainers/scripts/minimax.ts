// Minimax: el árbol completo, sin poda. Primero se despliegan las jugadas y respuestas, luego se evalúan
// las hojas y los valores suben nivel a nivel (máximo en nuestros turnos, mínimo en los del rival).
import { fmt, t } from '../../i18n';
import type { Script, StudioContext } from '../studio';
import type { TreeData } from '../types';
import { bars, pawns } from '../viz';
import { PRESETS } from './presets';
import { doneAt, lineTo, nodeValue, principal, renderTree, rootChild } from './tree';

interface Data {
  tree: TreeData;
  /** Nodos internos en el orden en que se conoce su valor (de abajo arriba). */
  order: number[];
  legal: number;
}

const c = t.explain.engines.minimax;

const uciOf = (ctx: StudioContext, san: string) => ctx.rules.legalMoves().find((m) => m.san === san)?.uci;

export const script: Script<Data> = {
  presets: [PRESETS.italian, PRESETS.start, PRESETS.backrank, PRESETS.bait],
  initial: 0,
  async load({ fen, client, rules }) {
    const tree = await client.explain<TreeData>('minimax', fen, 3, 3);
    const done = doneAt(tree);
    // A igualdad de paso, el más profundo primero: un padre se conoce justo después de su último hijo
    const order = tree.nodes
      .filter((n) => !n.leaf)
      .map((n) => n.id)
      .sort((a, b) => done[a] - done[b] || tree.nodes[b].depth - tree.nodes[a].depth);
    return { tree, order, legal: rules.legalMoves().length };
  },
  steps: [
    {
      title: c.steps[0],
      narrate: (d) => ({ text: c.ours(d.tree.nodes.filter((n) => n.depth === 1).length, d.legal) }),
      render(d, _f, stage) {
        renderTree(stage, d.tree, (n) => ({ hidden: n.depth > 1, classes: ['seen'] }), 0);
      },
      board: (d, _f, ctx) => ({
        arrows: d.tree.nodes
          .filter((n) => n.depth === 1)
          .map((n) => uciOf(ctx, n.san))
          .filter((u): u is string => !!u)
          .map((uci) => ({ uci, kind: 'pv' as const })),
      }),
    },
    {
      title: c.steps[1],
      narrate: (d) => ({ text: c.replies(d.tree.depth, d.tree.width, d.tree.nodes.filter((n) => n.leaf).length) }),
      render(d, _f, stage) {
        renderTree(stage, d.tree, () => ({ classes: ['seen'] }), 0);
      },
    },
    {
      title: c.steps[2],
      narrate: (d) => ({ text: c.leaves(d.tree.nodes.filter((n) => n.leaf).length), mood: 'focus' }),
      render(d, _f, stage) {
        renderTree(stage, d.tree, (n) => ({ classes: ['seen', n.leaf ? 'path' : ''], value: n.leaf ? nodeValue(n) : null }), 0);
      },
    },
    {
      title: c.steps[3],
      frames: (d) => d.order.length + 1,
      narrate(d, f) {
        if (f === 0) return { text: c.backupStart };
        const n = d.tree.nodes[d.order[f - 1]];
        if (n.id === 0) return { text: c.backupRoot(pawns(n.value, true)), mood: 'happy' };
        const best = d.tree.nodes.find((k) => k.parent === n.id && k.best);
        const line = lineTo(d.tree, n.id).join(' ');
        // n.depth impar: le toca al rival (minimiza)
        return { text: n.depth % 2 ? c.backupMin(line, pawns(n.value, true), best?.san ?? '') : c.backupMax(line, pawns(n.value, true), best?.san ?? '') };
      },
      render(d, f, stage) {
        const known = new Set(d.order.slice(0, f));
        const current = f > 0 ? d.order[f - 1] : -1;
        renderTree(
          stage,
          d.tree,
          (n) => {
            const isKnown = n.leaf || known.has(n.id);
            const chosenByCurrent = current >= 0 && n.parent === current && n.best;
            return {
              classes: ['seen', n.id === current ? 'current' : '', chosenByCurrent ? 'pv' : '', !isKnown ? 'pending' : ''],
              value: isKnown ? nodeValue(n) : null,
            };
          },
          current,
        );
      },
      board(d, f, ctx) {
        const current = f > 0 ? d.order[f - 1] : -1;
        const root = current > 0 ? rootChild(d.tree, current) : null;
        const uci = root && uciOf(ctx, root.san);
        return { arrows: uci ? [{ uci, kind: 'pv' }] : [] };
      },
    },
    {
      title: c.steps[4],
      narrate(d) {
        const pv = principal(d.tree);
        return { text: c.result(pawns(d.tree.value, true), pv.slice(1).map((id) => d.tree.nodes[id].san).join(' ')), mood: 'idea' };
      },
      render(d, _f, stage) {
        const pv = new Set(principal(d.tree));
        const b = Math.max(2, d.legal);
        const rows = [1, 2, 3, 4, 5, 6].map((depth) => {
          const n = b ** depth;
          return { label: c.plies(depth), value: Math.log10(n) / Math.log10(b ** 6), text: fmt(n), tone: 'considered' as const };
        });
        renderTree(
          stage,
          d.tree,
          (n) => ({ classes: ['seen', pv.has(n.id) ? 'pv' : ''], value: nodeValue(n) }),
          principal(d.tree).at(-1)!,
          `<p class="xv-caption">${c.explosion(b)}</p>${bars(rows, { wide: true })}<p class="xv-note">${c.horizon}</p>`,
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
