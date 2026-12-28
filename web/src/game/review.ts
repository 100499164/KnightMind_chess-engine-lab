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

export type MoveClass = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export const CLASS_ORDER: MoveClass[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

export const CLASS_INFO: Record<MoveClass, { label: string; symbol: string; suffix: string }> = {
  best: { label: t.review.classes.best, symbol: '★', suffix: '' },
  good: { label: t.review.classes.good, symbol: '✓', suffix: '' },
  inaccuracy: { label: t.review.classes.inaccuracy, symbol: '?!', suffix: '?!' },
  mistake: { label: t.review.classes.mistake, symbol: '?', suffix: '?' },
  blunder: { label: t.review.classes.blunder, symbol: '??', suffix: '??' },
};

// Umbrales de pérdida en puntos de probabilidad de victoria (0–100)
export const THRESHOLDS = { inaccuracy: 10, mistake: 20, blunder: 30 };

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

export interface MoveInput {
  /** Evaluación de la mejor jugada, desde quien mueve. */
  before: SideEval;
  /** Evaluación tras la jugada hecha, desde quien la hizo. */
  after: SideEval;
  /** ¿Es la jugada que habría elegido el motor? */
  isBest: boolean;
}

export interface MoveReview {
  loss: number;
  accuracy: number;
  cls: MoveClass;
  /** Tenía un mate a favor y lo dejó escapar. */
  missedMate: boolean;
}

export function reviewMove({ before, after, isBest }: MoveInput): MoveReview {
  const loss = isBest ? 0 : Math.max(0, winPercent(before) - winPercent(after));
  const missedMate = !isBest && before.mate !== null && before.mate > 0 && (after.mate === null || after.mate <= 0);
  let cls: MoveClass;
  if (isBest) cls = 'best';
  else if (loss >= THRESHOLDS.blunder) cls = 'blunder';
  else if (loss >= THRESHOLDS.mistake) cls = 'mistake';
  else if (loss >= THRESHOLDS.inaccuracy) cls = 'inaccuracy';
  else cls = 'good';
  // Dejar escapar un mate forzado es, como poco, un error
  if (missedMate && (cls === 'good' || cls === 'inaccuracy')) cls = 'mistake';
  return { loss, accuracy: isBest ? 100 : moveAccuracy(loss), cls, missedMate };
}

export interface SideSummary {
  moves: number;
  accuracy: number;
  counts: Record<MoveClass, number>;
}

/** Resumen de un bando: precisión media y cuántas jugadas de cada clase. */
export function summarize(reviews: MoveReview[]): SideSummary {
  const counts = Object.fromEntries(CLASS_ORDER.map((c) => [c, 0])) as Record<MoveClass, number>;
  for (const r of reviews) counts[r.cls]++;
  const accuracy = reviews.length ? reviews.reduce((s, r) => s + r.accuracy, 0) / reviews.length : 0;
  return { moves: reviews.length, accuracy, counts };
}
