import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/game/settings';
import { SAVED_GAME_KEY, loadSavedGame, parseSavedGame, saveGame, type SavedGame } from '../../src/game/saved-game';

const game = (): SavedGame => ({
  v: 1,
  config: {
    white: { kind: 'human' },
    black: { kind: 'engine', engine: 'alphabeta', movetimeMs: 1000 },
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    settings: structuredClone(DEFAULT_SETTINGS),
  },
  moves: ['e2e4', 'e7e5', 'g1f3'],
  evals: [null, { cp: 21, mate: null }, null],
  clock: { white: 175_000, black: 178_400 },
  hintsLeft: 2,
});

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

describe('saved game', () => {
  it('round-trips through storage', () => {
    const store = memory();
    saveGame(game(), store);
    expect(store.data.has(SAVED_GAME_KEY)).toBe(true);
    expect(loadSavedGame(store)).toEqual(game());
  });

  it('accepts a game without a clock and promotions in the moves', () => {
    const g = { ...game(), clock: null, moves: ['e7e8q'], evals: [null] };
    expect(parseSavedGame(JSON.stringify(g))).toEqual(g);
  });

  it('rejects missing, corrupt or inconsistent data', () => {
    expect(parseSavedGame(null)).toBeNull();
    expect(parseSavedGame('{not json')).toBeNull();
    expect(parseSavedGame(JSON.stringify({ ...game(), v: 0 }))).toBeNull();
    expect(parseSavedGame(JSON.stringify({ ...game(), moves: ['e2e9'] }))).toBeNull();
    expect(parseSavedGame(JSON.stringify({ ...game(), evals: [null] }))).toBeNull();
    expect(parseSavedGame(JSON.stringify({ ...game(), clock: { white: 1 } }))).toBeNull();
    const badPlayer = game();
    (badPlayer.config.black as unknown) = { kind: 'engine' };
    expect(parseSavedGame(JSON.stringify(badPlayer))).toBeNull();
  });
});
