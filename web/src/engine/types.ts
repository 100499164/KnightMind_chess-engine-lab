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
