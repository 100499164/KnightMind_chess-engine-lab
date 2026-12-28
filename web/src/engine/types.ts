export type Color = 'white' | 'black';

export interface LegalMove {
  uci: string;
  san: string;
  from: number;
  to: number;
  promo: '' | 'n' | 'b' | 'r' | 'q';
  capture: boolean;
  castle: boolean;
  enPassant: boolean;
}

export interface GameStatus {
  result: 'ongoing' | 'white' | 'black' | 'draw';
  reason: '' | 'checkmate' | 'stalemate' | 'repetition' | 'fifty' | 'material';
  turn: Color;
  inCheck: boolean;
}

export interface EngineDescriptor {
  id: string;
  name: string;
  description: string;
}

export interface SearchInfo {
  depth: number;
  seldepth: number;
  score: number;        // centipeones, desde el bando que piensa
  mate: number | null;  // mate en N (positivo: gana el que piensa)
  nodes: number;
  timeMs: number;
  pv: string[];
  pvSan: string[];
}

export interface SearchResult {
  best: string;
  san: string;
}

/** Una línea del análisis de una posición (engines/analysis.h). Puntuación desde el bando al turno. */
export interface AnalysisLine {
  uci: string;
  san: string;
  score: number;
  mate: number | null;
  pv: string[];
  pvSan: string[];
}

export interface PositionAnalysis {
  legal: number;
  best: AnalysisLine | null;
  /** Segunda mejor jugada, o null si solo había una legal. */
  second: AnalysisLine | null;
}

/** Letra de pieza en minúscula: p, n, b, r, q, k. */
export type PieceLetter = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

/** Hechos objetivos de una jugada, calculados en C++ (engines/analysis.cpp). */
export interface MoveFacts {
  san: string;
  piece: PieceLetter;
  from: string;
  to: string;
  capture: PieceLetter | null;
  check: boolean;
  mate: boolean;
  promotion: PieceLetter | null;
  castle: boolean;
  onlyLegal: boolean;
  develops: boolean;
  /** Piezas propias que el rival puede ganar tras la jugada (y antes no), de más a menos valiosa. */
  hangs: { piece: PieceLetter; square: string; loss: number }[];
  /** Material entregado en el intercambio inmediato (≥ 2 peones). */
  sacrifice: { piece: PieceLetter; value: number } | null;
  /** Objetivos atacados a la vez por la pieza movida. */
  fork: { piece: PieceLetter; square: string }[];
  defends: { piece: PieceLetter; square: string } | null;
  /** Material (centipeones) que gana la mejor línea y la jugada hecha, medido tras la respuesta. */
  bestGain: number;
  playedGain: number;
}
