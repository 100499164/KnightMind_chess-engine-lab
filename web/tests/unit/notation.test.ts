import { describe, expect, it } from 'vitest';
import type { LegalMove } from '../../src/engine/types';
import { describePosition, localSan, matchMove, pieceAt, speakMove, suggestions } from '../../src/game/notation';

// Jugadas legales mínimas: solo importan uci, san y promo
const mv = (uci: string, san: string, promo: LegalMove['promo'] = ''): LegalMove => ({
  uci,
  san,
  from: 0,
  to: 0,
  promo,
  capture: san.includes('x'),
  castle: san.startsWith('O-O'),
  enPassant: false,
});

const LEGAL = [
  mv('e2e4', 'e4'),
  mv('d2d4', 'd4'),
  mv('b1d2', 'Nbd2'),
  mv('f3d2', 'Nfd2'),
  mv('f3e5', 'Nxe5+'),
  mv('e1g1', 'O-O'),
  mv('e1c1', 'O-O-O'),
  mv('d1h5', 'Qh5'),
];

const PROMO = [mv('e7e8q', 'e8=Q', 'q'), mv('e7e8r', 'e8=R', 'r'), mv('e7e8b', 'e8=B', 'b'), mv('e7e8n', 'e8=N', 'n')];

describe('localSan', () => {
  it('keeps English notation untouched', () => {
    expect(localSan('Nxe5+', 'en')).toBe('Nxe5+');
  });
  it('translates piece letters and promotions to Spanish', () => {
    expect(localSan('Nxe5+', 'es')).toBe('Cxe5+');
    expect(localSan('Qh5', 'es')).toBe('Dh5');
    expect(localSan('e8=Q', 'es')).toBe('e8=D');
    expect(localSan('O-O', 'es')).toBe('O-O');
  });
});

describe('matchMove', () => {
  it('accepts plain SAN, UCI and moves without capture or check signs', () => {
    expect(matchMove('e4', LEGAL, 'en')).toMatchObject({ kind: 'move', move: { uci: 'e2e4' } });
    expect(matchMove('E2E4', LEGAL, 'en')).toMatchObject({ kind: 'move', move: { uci: 'e2e4' } });
    expect(matchMove('Ne5', LEGAL, 'en')).toMatchObject({ kind: 'move', move: { uci: 'f3e5' } });
    expect(matchMove('Nxe5+', LEGAL, 'en')).toMatchObject({ kind: 'move', move: { uci: 'f3e5' } });
  });

  it('reads Spanish piece letters', () => {
    expect(matchMove('Ce5', LEGAL, 'es')).toMatchObject({ kind: 'move', move: { uci: 'f3e5' } });
    expect(matchMove('Dh5', LEGAL, 'es')).toMatchObject({ kind: 'move', move: { uci: 'd1h5' } });
  });

  it('accepts castling written with zeros or letters', () => {
    expect(matchMove('0-0', LEGAL, 'es')).toMatchObject({ kind: 'move', move: { uci: 'e1g1' } });
    expect(matchMove('o-o-o', LEGAL, 'en')).toMatchObject({ kind: 'move', move: { uci: 'e1c1' } });
  });

  it('reports ambiguity and resolves it with a disambiguator', () => {
    const r = matchMove('Nd2', LEGAL, 'en');
    expect(r.kind).toBe('ambiguous');
    if (r.kind === 'ambiguous') expect(r.options.map((m) => m.san).sort()).toEqual(['Nbd2', 'Nfd2']);
    expect(matchMove('Cbd2', LEGAL, 'es')).toMatchObject({ kind: 'move', move: { uci: 'b1d2' } });
  });

  it('treats a lowercase piece letter as a piece when it is not a pawn move', () => {
    expect(matchMove('ce5', LEGAL, 'es')).toMatchObject({ kind: 'move', move: { uci: 'f3e5' } });
  });

  it('promotes to a queen by default and honours the chosen piece', () => {
    expect(matchMove('e8', PROMO, 'en')).toMatchObject({ kind: 'move', move: { uci: 'e7e8q' } });
    expect(matchMove('e8=C', PROMO, 'es')).toMatchObject({ kind: 'move', move: { uci: 'e7e8n' } });
    expect(matchMove('e8T', PROMO, 'es')).toMatchObject({ kind: 'move', move: { uci: 'e7e8r' } });
  });

  it('rejects illegal and empty input', () => {
    expect(matchMove('Ke2', LEGAL, 'en').kind).toBe('illegal');
    expect(matchMove('   ', LEGAL, 'en').kind).toBe('empty');
  });
});

describe('suggestions', () => {
  it('lists legal moves that start with the input, in the chosen notation', () => {
    expect(suggestions('C', LEGAL, 'es')).toEqual(['Cbd2', 'Cfd2', 'Cxe5+']);
    expect(suggestions('n', LEGAL, 'en')).toEqual(['Nbd2', 'Nfd2', 'Nxe5+']);
    expect(suggestions('', LEGAL, 'en')).toEqual([]);
  });
});

describe('speakMove', () => {
  it('describes moves in natural Spanish', () => {
    expect(speakMove('Nxe5+')).toBe('Caballo toma en e5, jaque');
    expect(speakMove('e4')).toBe('Peón a e4');
    expect(speakMove('exd5')).toBe('Peón de e toma en d5');
    expect(speakMove('O-O-O#')).toBe('Enroque largo, jaque mate');
    expect(speakMove('e8=Q')).toBe('Peón a e8 y corona dama');
    expect(speakMove('Nbd2')).toBe('Caballo de b a d2');
  });
});

describe('position helpers', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  it('names the piece on a square', () => {
    expect(pieceAt(START, 'g1')).toBe('un caballo blanco');
    expect(pieceAt(START, 'd8')).toBe('una dama negra');
    expect(pieceAt(START, 'e4')).toBeNull();
    expect(pieceAt(START, 'z9')).toBeNull();
  });

  it('describes a whole position', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1';
    expect(describePosition(fen, 'es')).toBe('Blancas: Rg1, peones f2 g2 h2. Negras: Rg8, peones f7 g7 h7. Juegan las negras.');
  });
});
