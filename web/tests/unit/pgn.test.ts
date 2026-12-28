import { describe, expect, it } from 'vitest';
import type { LegalMove } from '../../src/engine/types';
import { parsePgn, resolveSans, writePgn } from '../../src/game/pgn';

const SAMPLE = `[Event "Casual"]
[White "Morphy, Paul"]
[Black "Duke & Count"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 {Philidor} 3. d4 Bg4?! (3... exd4 4. Nxd4) 4. dxe5 Bxf3 5. Qxf3 dxe5
6. Bc4 Nf6 7. Qb3 $1 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8
13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

describe('parsePgn', () => {
  it('reads headers and the main line, ignoring comments, variations and NAGs', () => {
    const g = parsePgn(SAMPLE);
    expect(g.headers.White).toBe('Morphy, Paul');
    expect(g.headers.Black).toBe('Duke & Count');
    expect(g.result).toBe('1-0');
    expect(g.sans).toHaveLength(33);
    expect(g.sans.slice(0, 6)).toEqual(['e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4']);
    expect(g.sans.at(-1)).toBe('Rd8#');
    expect(g.sans).not.toContain('exd4');
  });

  it('accepts bare move lists, numbers glued to moves and black to move first', () => {
    expect(parsePgn('1.e4 e5 2.Nf3').sans).toEqual(['e4', 'e5', 'Nf3']);
    expect(parsePgn('12... Qh4+ 13. g3 *').sans).toEqual(['Qh4+', 'g3']);
    expect(parsePgn('e4 e5').result).toBe('*');
  });

  it('stops at the end of the first game', () => {
    const two = `[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n\n[Result "1-0"]\n\n1. e4 1-0`;
    const g = parsePgn(two);
    expect(g.sans).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(g.result).toBe('0-1');
  });

  it('ignores line comments and escaped quotes in headers', () => {
    const g = parsePgn(`[Event "The \\"Immortal\\""]\n1. e4 ; a comment\ne5`);
    expect(g.headers.Event).toBe('The "Immortal"');
    expect(g.sans).toEqual(['e4', 'e5']);
  });
});

describe('resolveSans', () => {
  const mv = (uci: string, san: string): LegalMove => ({
    uci,
    san,
    from: 0,
    to: 0,
    promo: '',
    capture: false,
    castle: false,
    enPassant: false,
  });
  // Posición de juguete: tras cada jugada solo existen estas
  const book: LegalMove[][] = [[mv('e2e4', 'e4'), mv('d2d4', 'd4')], [mv('e7e5', 'e5')], [mv('b1d2', 'Nbd2'), mv('f3d2', 'Nfd2')]];
  const legalAt = (played: LegalMove[]) => book[played.length] ?? [];

  it('maps SAN to legal moves', () => {
    const r = resolveSans(['e4', 'e5'], legalAt);
    expect(r.ok && r.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5']);
  });

  it('reports the first illegal or ambiguous move', () => {
    expect(resolveSans(['e4', 'Ke2'], legalAt)).toEqual({ ok: false, ply: 1, san: 'Ke2', reason: 'illegal' });
    expect(resolveSans(['e4', 'e5', 'Nd2'], legalAt)).toMatchObject({ ok: false, ply: 2, reason: 'ambiguous' });
  });
});

describe('writePgn', () => {
  it('numbers moves, adds annotations and round-trips through the reader', () => {
    const text = writePgn({
      headers: [['White', 'Ana'], ['Black', 'Luis "el Rápido"']],
      startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      sans: ['f3', 'e5', 'g4', 'Qh4#'],
      result: '0-1',
      notes: [undefined, undefined, { suffix: '??', comment: 'Error grave. Mejor era e4.' }],
    });
    expect(text).toContain('1. f3 e5 2. g4?? { Error grave. Mejor era e4. } Qh4# 0-1');
    const back = parsePgn(text);
    expect(back.sans).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(back.headers.Black).toBe('Luis "el Rápido"');
  });

  it('starts with an ellipsis when black moves first and wraps long lines', () => {
    const text = writePgn({ headers: [], startFen: '8/8/8/8/8/8/8/k6K b - - 0 30', sans: Array(40).fill('Kb1'), result: '*' });
    expect(text).toContain('30... Kb1 31. Kb1');
    for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(80);
  });
});
