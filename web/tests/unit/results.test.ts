import { describe, expect, it } from 'vitest';
import { MAX_ELO, RESULTS, byStrength, eloOf, pairResult } from '../../src/data/results';

describe('tournament results', () => {
  it('anchors the random engine at 0 Elo', () => {
    expect(eloOf('random')).toBe(0);
    expect(eloOf('does-not-exist')).toBe(-1);
  });

  it('sorts engines from weakest to strongest', () => {
    const ids = byStrength(RESULTS.engines, (e) => e.id).map((e) => e.id);
    expect(ids[0]).toBe('random');
    expect(eloOf(ids[ids.length - 1])).toBe(MAX_ELO);
  });

  it('returns pair results from either side', () => {
    const p = RESULTS.pairs[0];
    const flipped = pairResult(p.b, p.a)!;
    expect(flipped).toEqual({ a: p.b, b: p.a, winsA: p.winsB, draws: p.draws, winsB: p.winsA });
    expect(pairResult(p.a, p.b)).toEqual(p);
  });

  it('has consistent game counts', () => {
    for (const p of RESULTS.pairs) expect(p.winsA + p.draws + p.winsB).toBe(RESULTS.gamesPerPair);
  });
});
