// Rendimiento estimado de una partida en la escala de Elo del laboratorio. `chess_cli calibrate` hace jugar
// a cada motor, analiza sus partidas con las mismas fórmulas que esta página y ajusta una recta entre la
// precisión en posiciones disputadas y el Elo del torneo. Es una cifra orientativa y relativa a estos
// motores, no un Elo de FIDE ni de ningún servidor.
import calibration from '../data/accuracy-elo.json';
import type { MoveReview } from './review';

export interface Calibration {
  slope: number;
  intercept: number;
  r: number;
  minElo: number;
  maxElo: number;
}

export interface Performance {
  elo: number;
  /** Fuera del rango de los motores con los que se calibró: se muestra como «< mínimo» o «> máximo». */
  range: 'below' | 'inside' | 'above';
  moves: number;
}

/** Hacen falta unas cuantas jugadas disputadas para que la cifra signifique algo. */
export const MIN_CONTESTED = 6;

export const CALIBRATION: Calibration = calibration;

export function performance(reviews: MoveReview[], cal: Calibration = CALIBRATION): Performance | null {
  const moves = reviews.filter((r) => r.scored && r.contested);
  if (moves.length < MIN_CONTESTED) return null;
  const accuracy = moves.reduce((s, r) => s + r.accuracy, 0) / moves.length;
  const raw = cal.intercept + cal.slope * accuracy;
  if (raw < cal.minElo) return { elo: cal.minElo, range: 'below', moves: moves.length };
  if (raw > cal.maxElo) return { elo: cal.maxElo, range: 'above', moves: moves.length };
  return { elo: Math.round(raw / 25) * 25, range: 'inside', moves: moves.length };
}
