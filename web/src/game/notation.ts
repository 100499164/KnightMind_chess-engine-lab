// Notación algebraica para el modo a ciegas: interpretar lo que escribe el jugador (en notación
// española o inglesa) y describir jugadas en lenguaje natural para leerlas en voz alta.
import type { LegalMove } from '../engine/types';

export type Notation = 'es' | 'en';

// Letras de pieza: inglés (como las genera el motor) → español
const EN_TO_ES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
const ES_TO_EN: Record<string, string> = { R: 'K', D: 'Q', T: 'R', A: 'B', C: 'N', P: '' };
const PIECE_NAME: Record<string, string> = { K: 'Rey', Q: 'Dama', R: 'Torre', B: 'Alfil', N: 'Caballo' };
const PROMO_NAME: Record<string, string> = { Q: 'dama', R: 'torre', B: 'alfil', N: 'caballo' };
const COLOR_PIECE: Record<string, string> = { k: 'rey', q: 'dama', r: 'torre', b: 'alfil', n: 'caballo', p: 'peón' };

/** SAN del motor (inglés) en la notación elegida. */
export function localSan(san: string, notation: Notation): string {
  if (notation === 'en') return san;
  return san.replace(/^[KQRBN]/, (p) => EN_TO_ES[p]).replace(/=([QRBN])/, (_, p) => `=${EN_TO_ES[p]}`);
}

/** Forma canónica para comparar: sin jaques, capturas, signos ni espacios; enroques con O. */
function canonical(s: string): string {
  const t = s.trim().replace(/[+#!?\s]/g, '');
  if (/^[O0o]-?[O0o]-?[O0o]$/.test(t)) return 'O-O-O';
  if (/^[O0o]-?[O0o]$/.test(t)) return 'O-O';
  return t.replace(/[x×:=-]/g, '');
}

/** Traduce la entrada del jugador a SAN inglés canónico (sin x, +, =). */
function toEnglish(input: string, notation: Notation): string {
  let s = canonical(input);
  if (s.startsWith('O-O')) return s;
  if (notation === 'es') {
    s = s.replace(/^[RDTACP]/, (p) => ES_TO_EN[p]);
    // Promoción: e8D → e8Q
    s = s.replace(/([a-h][18])([DTAC])$/, (_, sq, p) => sq + ES_TO_EN[p]);
  }
  return s;
}

export type MatchResult =
  | { kind: 'move'; move: LegalMove }
  | { kind: 'ambiguous'; options: LegalMove[] }
  | { kind: 'illegal' }
  | { kind: 'empty' };

/** Busca la jugada legal que corresponde a lo escrito. Acepta también UCI (e2e4, e7e8q). */
export function matchMove(input: string, legal: LegalMove[], notation: Notation): MatchResult {
  const raw = input.trim();
  if (!raw) return { kind: 'empty' };
  const uci = legal.find((m) => m.uci === raw.toLowerCase());
  if (uci) return { kind: 'move', move: uci };

  const tries = [raw];
  // "cf3" escrito en minúscula: si no es una jugada de peón, probar como pieza
  if (/^[a-z]/.test(raw)) tries.push(raw[0].toUpperCase() + raw.slice(1));
  for (const attempt of tries) {
    const want = toEnglish(attempt, notation);
    const exact = legal.filter((m) => canonical(m.san) === want);
    if (exact.length === 1) return { kind: 'move', move: exact[0] };
    // Sin desambiguar: "Nd2" cuando hay Nbd2 y Nfd2
    const loose = legal.filter((m) => canonical(m.san).replace(/^([KQRBN])[a-h1-8]{1,2}([a-h][1-8].*)$/, '$1$2') === want);
    if (loose.length > 1) return { kind: 'ambiguous', options: loose };
    if (loose.length === 1) return { kind: 'move', move: loose[0] };
    // Promoción sin pieza: e8 → dama por defecto
    const promo = legal.filter((m) => m.promo === 'q' && canonical(m.san).replace(/Q$/, '') === want);
    if (promo.length === 1) return { kind: 'move', move: promo[0] };
  }
  return { kind: 'illegal' };
}

/** Jugadas legales que empiezan por lo escrito (para autocompletar). */
export function suggestions(input: string, legal: LegalMove[], notation: Notation, max = 8): string[] {
  const raw = input.trim();
  const all = legal.map((m) => localSan(m.san, notation)).sort();
  if (!raw) return [];
  // Con mayúscula inicial se busca una pieza; en minúscula vale tanto "cf3" como "c4"
  const exact = /^[A-Z]/.test(raw);
  const norm = (s: string) => (exact ? canonical(s) : canonical(s).toLowerCase());
  const want = norm(raw);
  return all.filter((s) => norm(s).startsWith(want)).slice(0, max);
}

/** "Nxe5+" → "Caballo toma en e5, jaque". */
export function speakMove(san: string): string {
  const check = san.endsWith('#') ? ', jaque mate' : san.endsWith('+') ? ', jaque' : '';
  const s = san.replace(/[+#]/g, '');
  if (s === 'O-O') return `Enroque corto${check}`;
  if (s === 'O-O-O') return `Enroque largo${check}`;
  const m = s.match(/^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/);
  if (!m) return san;
  const [, piece, fromFile, fromRank, capture, to, promo] = m;
  let text: string;
  if (piece) {
    const from = (fromFile ?? '') + (fromRank ?? '');
    text = `${PIECE_NAME[piece]}${from ? ` de ${from}` : ''} ${capture ? 'toma en' : 'a'} ${to}`;
  } else {
    text = capture ? `Peón de ${fromFile} toma en ${to}` : `Peón a ${to}`;
  }
  if (promo) text += ` y corona ${PROMO_NAME[promo]}`;
  return text + check;
}

/** Qué hay en una casilla de una FEN: "un caballo negro" o null si está vacía. */
export function pieceAt(fen: string, square: string): string | null {
  const file = 'abcdefgh'.indexOf(square[0]);
  const rank = Number(square[1]);
  if (file < 0 || !(rank >= 1 && rank <= 8)) return null;
  const row = fen.split(' ')[0].split('/')[8 - rank];
  let f = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) {
      f += Number(ch);
      continue;
    }
    if (f === file) {
      const white = ch === ch.toUpperCase();
      const name = COLOR_PIECE[ch.toLowerCase()];
      const article = name === 'dama' || name === 'torre' ? 'una' : 'un';
      const color = white ? (article === 'una' ? 'blanca' : 'blanco') : article === 'una' ? 'negra' : 'negro';
      return `${article} ${name} ${color}`;
    }
    f++;
  }
  return null;
}

/** Describe una posición pieza a pieza: "Blancas: Rg1, Tf1, peones f2 g2 h2. Negras: …". */
export function describePosition(fen: string, notation: Notation): string {
  const [board, turn] = fen.split(' ');
  const order = 'kqrbnp';
  const sides: Record<'w' | 'b', { piece: string; sq: string }[]> = { w: [], b: [] };
  board.split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        f += Number(ch);
        continue;
      }
      sides[ch === ch.toUpperCase() ? 'w' : 'b'].push({ piece: ch.toLowerCase(), sq: 'abcdefgh'[f] + (8 - r) });
      f++;
    }
  });
  const letter = (p: string) => localSan(p.toUpperCase() + 'a1', notation).slice(0, -2);
  const side = (list: { piece: string; sq: string }[]) => {
    list.sort((a, b) => order.indexOf(a.piece) - order.indexOf(b.piece));
    const pieces = list.filter((x) => x.piece !== 'p').map((x) => letter(x.piece) + x.sq);
    const pawns = list.filter((x) => x.piece === 'p').map((x) => x.sq);
    if (pawns.length) pieces.push(`${pawns.length === 1 ? 'peón' : 'peones'} ${pawns.join(' ')}`);
    return pieces.join(', ');
  };
  return `Blancas: ${side(sides.w)}. Negras: ${side(sides.b)}. Juegan las ${turn === 'b' ? 'negras' : 'blancas'}.`;
}
