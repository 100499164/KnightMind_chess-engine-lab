// Revisión de partidas: a partir de la evaluación del motor antes y después de cada jugada calcula
// cuánto empeoró la jugada (en probabilidad de ganar), la clasifica y saca la precisión de cada bando.
// Las fórmulas son las habituales en los servidores de ajedrez (probabilidad de victoria logística y
// precisión exponencial sobre la pérdida).
import { t } from '../i18n';

/** Evaluación desde el punto de vista del bando que mueve en esa posición. */
export interface SideEval {
  cp: number;
  /**
   * Mate en N (positivo: da mate quien mueve; negativo: lo recibe). 0 = la partida ya terminó en mate y el
   * signo de `cp` dice quién ganó, para que cambiar de punto de vista siga funcionando.
   */
  mate: number | null;
}

/** Evaluación de una posición en la que el bando que mueve ya está mateado. */
export const MATED: SideEval = { cp: -1, mate: 0 };

export type MoveClass =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

/** Orden en el que se muestran las clases (de la mejor a la peor). */
export const CLASS_ORDER: MoveClass[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/** Clases que merecen destacarse al recorrer la partida («momentos clave»). */
export const KEY_CLASSES: MoveClass[] = ['brilliant', 'great', 'miss', 'mistake', 'blunder'];

export const CLASS_INFO: Record<MoveClass, { label: string; symbol: string; suffix: string }> = {
  brilliant: { label: t.review.classes.brilliant, symbol: '!!', suffix: '!!' },
  great: { label: t.review.classes.great, symbol: '!', suffix: '!' },
  best: { label: t.review.classes.best, symbol: '★', suffix: '' },
  excellent: { label: t.review.classes.excellent, symbol: '✓', suffix: '' },
  good: { label: t.review.classes.good, symbol: '·', suffix: '' },
  book: { label: t.review.classes.book, symbol: '≡', suffix: '' },
  forced: { label: t.review.classes.forced, symbol: '→', suffix: '' },
  inaccuracy: { label: t.review.classes.inaccuracy, symbol: '?!', suffix: '?!' },
  mistake: { label: t.review.classes.mistake, symbol: '?', suffix: '?' },
  miss: { label: t.review.classes.miss, symbol: '✕', suffix: '?' },
  blunder: { label: t.review.classes.blunder, symbol: '??', suffix: '??' },
};

// Umbrales de pérdida en puntos de probabilidad de victoria (0–100)
export const THRESHOLDS = { excellent: 3, inaccuracy: 10, mistake: 20, blunder: 30 };
// Una jugada es «la única buena» si la segunda mejor deja al menos estos puntos por el camino
export const ONLY_MOVE_GAP = 15;

/** Probabilidad de ganar (0–100) para quien mueve. */
export function winPercent(e: SideEval): number {
  if (e.mate !== null) return e.mate > 0 || (e.mate === 0 && e.cp > 0) ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * e.cp)) - 1);
}

/** La misma evaluación vista por el rival (la posición siguiente la mueve el otro bando). */
export function flip(e: SideEval): SideEval {
  return { cp: -e.cp, mate: e.mate === null ? null : -e.mate || 0 };
}

/** Precisión de una jugada (0–100) según los puntos de probabilidad perdidos. */
export function moveAccuracy(loss: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669;
  return Math.min(100, Math.max(0, a));
}

/** Hechos de la jugada que influyen en la clase (subconjunto de MoveFacts, engine/types.ts). */
export interface ClassFacts {
  onlyLegal: boolean;
  mate?: boolean;
  sacrifice: { value: number } | null;
  bestGain: number;
  playedGain: number;
}

export interface MoveInput {
  /** Evaluación de la mejor jugada, desde quien mueve. */
  before: SideEval;
  /** Evaluación tras la jugada hecha, desde quien la hizo. */
  after: SideEval;
  /** ¿Es la jugada que habría elegido el motor? */
  isBest: boolean;
  /** Evaluación de la segunda mejor jugada, desde quien mueve (null: no había otra o no se sabe). */
  second?: SideEval | null;
  /** La jugada sigue la teoría de aperturas. */
  book?: boolean;
  /** Recaptura en la casilla donde el rival acaba de capturar (la «única jugada» obvia). */
  recapture?: boolean;
  /** La jugada anterior del rival fue un error que se podía castigar. */
  opponentErred?: boolean;
  facts?: ClassFacts | null;
}

export interface MoveReview {
  loss: number;
  accuracy: number;
  cls: MoveClass;
  /** Tenía un mate a favor y lo dejó escapar. */
  missedMate: boolean;
  /** Cuenta para la precisión (las jugadas de libro y las forzadas no). */
  scored: boolean;
  /** La posición estaba disputada antes de la jugada (20–80 % de ganar): base del Elo estimado. */
  contested: boolean;
}

/** Clase según la pérdida, sin matices. */
function byLoss(loss: number): MoveClass {
  if (loss >= THRESHOLDS.blunder) return 'blunder';
  if (loss >= THRESHOLDS.mistake) return 'mistake';
  if (loss >= THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (loss >= THRESHOLDS.excellent) return 'good';
  return 'excellent';
}

export function reviewMove(input: MoveInput): MoveReview {
  const { before, after, isBest, second = null, facts = null } = input;
  const loss = isBest ? 0 : Math.max(0, winPercent(before) - winPercent(after));
  const missedMate = !isBest && before.mate !== null && before.mate > 0 && (after.mate === null || after.mate <= 0);
  const accuracy = isBest ? 100 : moveAccuracy(loss);
  const contested = winPercent(before) >= 20 && winPercent(before) <= 80;
  const done = (cls: MoveClass, scored = true): MoveReview => ({ loss, accuracy, cls, missedMate, scored, contested });

  if (facts?.onlyLegal) return done('forced', false);
  // La teoría manda salvo que el motor vea un error claro (p. ej. el «mate del loco» está en la lista)
  if (input.book && loss < THRESHOLDS.inaccuracy) return done('book', false);

  const wpBefore = winPercent(before);
  const wpAfter = winPercent(after);
  const sound = isBest || loss < 2;
  // ¿Era la única jugada buena? La segunda mejor cede mucho y no seguía ganando de sobra
  const onlyMove = !!second && wpBefore - winPercent(second) >= ONLY_MOVE_GAP && winPercent(second) <= 80;
  // Brillante: un sacrificio de verdad que es la mejor jugada y no deja la partida perdida, cuando aún no
  // estaba todo decidido o cuando es precisamente el sacrificio lo que gana
  if (sound && facts?.sacrifice && wpAfter >= 45 && (wpBefore < 90 || onlyMove)) return done('brilliant');
  // Genial: la única jugada buena cuando aún había partida (el mate y las recapturas obvias no cuentan)
  if (isBest && onlyMove && !input.recapture && !facts?.mate && wpAfter >= 30) return done('great');
  if (isBest) return done('best');

  let cls = byLoss(loss);
  // Dejar escapar un mate forzado es, como poco, un error
  if (missedMate && (cls === 'excellent' || cls === 'good' || cls === 'inaccuracy')) cls = 'mistake';
  // Fallo: el rival se equivocó, la mejor línea lo castigaba y esta jugada no (pero tampoco hunde la partida)
  const punishable = missedMate || (facts !== null && facts.bestGain >= 200 && facts.playedGain < facts.bestGain - 150);
  if (input.opponentErred && punishable && loss >= THRESHOLDS.inaccuracy && wpAfter >= 40) cls = 'miss';
  return done(cls);
}

export interface SideSummary {
  moves: number;
  accuracy: number;
  counts: Record<MoveClass, number>;
}

/** Resumen de un bando: precisión media (sin libro ni forzadas) y cuántas jugadas de cada clase. */
export function summarize(reviews: MoveReview[]): SideSummary {
  const counts = Object.fromEntries(CLASS_ORDER.map((c) => [c, 0])) as Record<MoveClass, number>;
  for (const r of reviews) counts[r.cls]++;
  const scored = reviews.filter((r) => r.scored);
  const accuracy = scored.length ? scored.reduce((s, r) => s + r.accuracy, 0) / scored.length : 0;
  return { moves: reviews.length, accuracy, counts };
}

export type Phase = 'opening' | 'middlegame' | 'endgame';
export const PHASES: Phase[] = ['opening', 'middlegame', 'endgame'];

const PHASE_VALUE: Record<string, number> = { n: 3, b: 3, r: 5, q: 9 };

/**
 * Fase de la partida en la posición de una FEN antes de la jugada número `ply` (0 = la primera): final si
 * entre los dos bandos quedan 13 puntos o menos de piezas (sin peones ni reyes), apertura durante las
 * primeras doce jugadas de cada bando y medio juego el resto.
 */
export function phaseOf(fen: string, ply: number): Phase {
  let material = 0;
  for (const ch of fen.split(' ')[0]) material += PHASE_VALUE[ch.toLowerCase()] ?? 0;
  if (material <= 13) return 'endgame';
  return ply < 24 ? 'opening' : 'middlegame';
}

/** Precisión de un bando en cada fase (null si no jugó ninguna jugada puntuable en ella). */
export function phaseAccuracy(reviews: MoveReview[], phases: Phase[]): Record<Phase, number | null> {
  const out = { opening: null, middlegame: null, endgame: null } as Record<Phase, number | null>;
  for (const phase of PHASES) {
    const rs = reviews.filter((r, i) => phases[i] === phase && r.scored);
    if (rs.length) out[phase] = rs.reduce((s, r) => s + r.accuracy, 0) / rs.length;
  }
  return out;
}
