import { describe, expect, it } from 'vitest';
import { t } from '../../src/i18n';
import { bars, layoutTree, lineChart, pawns, pieceAt, waterfall } from '../../src/explainers/viz';
import { doneAt, lineTo, principal } from '../../src/explainers/scripts/tree';
import type { TreeData, TreeNode } from '../../src/explainers/types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Árbol de dos niveles: raíz → a, b; a → a1, a2; b → b1. */
function tree(): TreeData {
  const node = (id: number, parent: number, depth: number, san: string, extra: Partial<TreeNode> = {}): TreeNode => ({
    id, parent, depth, san, alpha: 0, beta: 0, value: 0, visit: id, pruned: false, leaf: depth === 2, best: false, ...extra,
  });
  return {
    depth: 2, width: 2, value: 30, steps: 6, minimaxNodes: 6, alphaBetaNodes: 6, otherOrderNodes: 6,
    nodes: [
      node(0, -1, 0, ''),
      node(1, 0, 1, 'e4', { best: true, visit: 1 }),
      node(2, 1, 2, 'e5', { best: true, visit: 2 }),
      node(3, 1, 2, 'c5', { visit: 3 }),
      node(4, 0, 1, 'd4', { visit: 4 }),
      node(5, 4, 2, 'd5', { visit: 5 }),
    ],
  };
}

describe('explainer drawing helpers', () => {
  it('formats centipawns as pawns, with mates and signs', () => {
    expect(pawns(123, true)).toBe('+1,2');
    expect(pawns(-40)).toBe('−0,4');
    expect(pawns(-4)).toBe('0,0');
    expect(pawns(29_990)).toBe('M');
    expect(pawns(-29_990)).toBe('−M');
  });

  it('reads pieces from a FEN by square index', () => {
    expect(pieceAt(START, 4)).toBe('K');
    expect(pieceAt(START, 59)).toBe('q');
    expect(pieceAt(START, 28)).toBe('');
  });

  it('centres every parent over its children', () => {
    const t = tree();
    const L = layoutTree(t.nodes);
    expect(L.x(1)).toBe((L.x(2) + L.x(3)) / 2);
    expect(L.x(4)).toBe(L.x(5));
    expect(L.y(2)).toBeGreaterThan(L.y(1));
    expect(L.children[0]).toEqual([1, 4]);
  });

  it('follows the best children and knows when each value is settled', () => {
    const t = tree();
    expect(principal(t)).toEqual([0, 1, 2]);
    expect(lineTo(t, 3)).toEqual(['e4', 'c5']);
    // Un padre se conoce en el último paso de su subárbol
    expect(doneAt(t)).toEqual([5, 3, 2, 3, 5, 5]);
  });

  it('draws diverging bars around the middle and marks the chosen row', () => {
    const html = bars(
      [
        { label: 'Qxd5', value: 0.5, text: '+1', tone: 'chosen' },
        { label: 'exd5', value: -1, text: '−8', tone: 'discarded' },
      ],
      { diverging: true },
    );
    expect(html).toContain('--from:50%;--to:75%');
    expect(html).toContain('--from:0%;--to:50%');
    expect(html).toContain('xv-bar-row chosen');
  });

  it('adds every term of a waterfall into its total', () => {
    const html = waterfall(
      [
        { label: 'A', value: 100, text: '+1' },
        { label: 'B', value: -50, text: '−0,5' },
      ],
      'Total',
      '+0,5',
    );
    expect(html.match(/xv-fall-row/g)).toHaveLength(3);
    expect(html).toContain('xv-fall-row down');
  });

  it('labels each line of a chart at its end', () => {
    const svg = lineChart([1, 10, 100], [{ label: 'e4', cls: 's1', values: [0, 0.2, 0.3] }], { yLabel: 'share', xLabel: 'iterations' });
    expect(svg).toContain('class="xv-end s1"');
    expect(svg.match(/<circle/g)).toHaveLength(3);
  });
});

describe('explainer scripts', () => {
  const ids = ['random', 'greedy', 'policy', 'minimax', 'mcts', 'alphazero', 'pns', 'alphabeta', 'evolved', 'nnue'] as const;

  it.each(ids)('%s has one translated title per step', async (id) => {
    const { script } = await import(`../../src/explainers/scripts/${id}.ts`);
    const copy = t.explain.engines[id];
    expect(script.steps.map((s: { title: string }) => s.title)).toEqual(copy.steps);
    expect(script.presets[script.initial]).toBeDefined();
  });
});
