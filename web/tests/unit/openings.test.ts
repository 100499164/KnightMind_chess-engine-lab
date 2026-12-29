import { describe, expect, it } from 'vitest';
import { bookInfo, positionKey, type OpeningTable } from '../../src/game/openings';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const E4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const H4 = 'rnbqkbnr/pppp1ppp/8/4p3/4P2P/8/PPPP1PP1/RNBQKBNR b KQkq - 0 2';

const table: OpeningTable = {
  [positionKey(E4)]: ['B00', "King's Pawn Game"],
  [positionKey(E4E5)]: 0,
};

describe('openings', () => {
  it('keys positions by board, side and castling rights', () => {
    expect(positionKey(E4)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq');
  });
  it('counts book moves and names the opening', () => {
    expect(bookInfo(table, [START, E4, E4E5, H4], true)).toEqual({
      bookPlies: 2,
      opening: { eco: 'B00', name: "King's Pawn Game" },
    });
  });
  it('has no theory for games from a custom position', () => {
    expect(bookInfo(table, [E4, E4E5], false)).toEqual({ bookPlies: 0, opening: null });
  });
});
