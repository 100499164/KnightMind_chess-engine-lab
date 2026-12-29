import { describe, expect, it } from 'vitest';
import {
  emptyStats,
  isCorrect,
  loadStats,
  pickPuzzle,
  recordResult,
  saveStats,
  solverMoves,
  updateRating,
  type Puzzle,
} from '../../src/game/puzzles';

const puzzle = (id: number, rating: number, themes: Puzzle['themes'] = ['material']): Puzzle => ({
  id,
  fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
  moves: ['e1e2', 'e8e7', 'e2e3', 'e7e6'],
  rating,
  themes,
});

describe('puzzle rating', () => {
  it('moves like Elo with K = 32', () => {
    expect(updateRating(1000, 1000, true)).toBe(1016);
    expect(updateRating(1000, 1000, false)).toBe(984);
    // Fallar uno muy fácil cuesta más que fallar uno muy difícil
    expect(1000 - updateRating(1000, 600, false)).toBeGreaterThan(1000 - updateRating(1000, 1400, false));
  });

  it('records streaks, best streak and solved ids once', () => {
    let s = emptyStats();
    const p = puzzle(7, 1000);
    s = recordResult(s, p, true).stats;
    s = recordResult(s, puzzle(8, 1000), true).stats;
    expect(s.streak).toBe(2);
    const res = recordResult(s, puzzle(9, 1000), false);
    expect(res.delta).toBeLessThan(0);
    expect(res.stats.streak).toBe(0);
    expect(res.stats.bestStreak).toBe(2);
    expect(res.stats.solved).toEqual([7, 8]);
    expect(res.stats.played).toBe(3);
  });
});

describe('puzzle moves', () => {
  it('accepts the solution or any mate', () => {
    const p = puzzle(1, 1000);
    expect(solverMoves(p)).toBe(2);
    expect(isCorrect(p, 1, 'e8e7', false)).toBe(true);
    expect(isCorrect(p, 1, 'e8d7', false)).toBe(false);
    expect(isCorrect(p, 1, 'e8d7', true)).toBe(true);
  });
});

describe('picking puzzles', () => {
  const all = [puzzle(1, 600, ['mate']), puzzle(2, 1000), puzzle(3, 1400, ['fork']), puzzle(4, 1800, ['fork'])];

  it('stays near the rating, shifted by difficulty', () => {
    const near = (difficulty: 'easier' | 'normal' | 'harder') =>
      pickPuzzle(all.slice(0), { ...emptyStats(), rating: 1050 }, 'all', difficulty, null, () => 0)!.id;
    expect(near('normal')).toBe(2);
    expect(near('harder')).toBe(3);
    expect(near('easier')).toBe(1);
  });

  it('filters by theme, skips solved ones and the current one', () => {
    const stats = { ...emptyStats(), rating: 1400, solved: [3] };
    expect(pickPuzzle(all, stats, 'fork', 'normal', null, () => 0)!.id).toBe(4);
    expect(pickPuzzle(all, emptyStats(), 'mate', 'normal', 1)).toBeNull();
    // Si ya resolvió todos los del tema, repite
    expect(pickPuzzle(all, { ...emptyStats(), solved: [1] }, 'mate', 'normal')!.id).toBe(1);
  });
});

describe('stored stats', () => {
  it('round-trips and survives garbage', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const s = { ...emptyStats(), rating: 1234, streak: 3, bestStreak: 5, played: 9, solved: [1, 2] };
    saveStats(s, storage);
    expect(loadStats(storage)).toEqual(s);
    store.set('km-puzzles', '{not json');
    expect(loadStats(storage)).toEqual(emptyStats());
  });
});
