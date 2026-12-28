import { describe, expect, it } from 'vitest';
import { describePosition, pieceAt, speakMove } from '../../src/game/notation';
import { detectLang, lookup } from '../../src/i18n';
import { en } from '../../src/i18n/en';
import { es } from '../../src/i18n/es';

/** Rutas de todas las hojas de un diccionario, con el tipo de cada una. */
function shape(obj: unknown, prefix = ''): string[] {
  if (Array.isArray(obj)) return [`${prefix}[${obj.length}]`, ...obj.flatMap((v, i) => shape(v, `${prefix}.${i}`))];
  if (obj && typeof obj === 'object')
    return Object.entries(obj).flatMap(([k, v]) => shape(v, prefix ? `${prefix}.${k}` : k));
  return [`${prefix}:${typeof obj}`];
}

describe('detectLang', () => {
  it('prefers the stored choice', () => {
    expect(detectLang('es', ['en-US'])).toBe('es');
    expect(detectLang('en', ['es-ES'])).toBe('en');
  });
  it('falls back to the first known browser language', () => {
    expect(detectLang(null, ['fr-FR', 'es-MX', 'en'])).toBe('es');
    expect(detectLang('de', ['EN-gb'])).toBe('en');
  });
  it('defaults to English', () => {
    expect(detectLang(null, [])).toBe('en');
    expect(detectLang(null, ['fr', 'de'])).toBe('en');
  });
});

describe('dictionaries', () => {
  it('have the same shape in both languages', () => {
    expect(shape(en)).toEqual(shape(es));
  });
  it('have no empty texts', () => {
    const empty = (d: object) => shape(d).filter((p) => p.endsWith(':string')).filter((p) => !lookup(p.slice(0, -7), d as never));
    expect(empty(es)).toEqual([]);
    expect(empty(en)).toEqual([]);
  });
  it('look up texts by path', () => {
    expect(lookup('nav.engines', en)).toBe(en.nav.engines);
    expect(lookup('nav.missing', en)).toBeUndefined();
    expect(lookup('nav', en)).toBeUndefined();
  });
});

describe('English notation words', () => {
  it('speaks moves in English', () => {
    expect(speakMove('Nxe5+', en.notation)).toBe('Knight takes on e5, check');
    expect(speakMove('exd5', en.notation)).toBe('e-pawn takes on d5');
    expect(speakMove('e8=Q', en.notation)).toBe('Pawn to e8 and promotes to a queen');
    expect(speakMove('O-O#', en.notation)).toBe('Castles kingside, checkmate');
  });
  it('describes squares and positions', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(pieceAt(start, 'g1', en.notation)).toBe('a white knight');
    const fen = '6k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1';
    expect(describePosition(fen, 'en', en.notation)).toBe('White: Kg1, pawns f2 g2 h2. Black: Kg8, pawns f7 g7 h7. Black to move.');
  });
});
