// Resultados del torneo todos contra todos (`chess_cli tournament`, ver README).
// El Elo es relativo: el motor aleatorio vale 0. No es comparable con el Elo FIDE.
import raw from './results.json';

export interface EngineResult {
  id: string;
  elo: number;
  points: number;
  games: number;
}

export interface PairResult {
  a: string;
  b: string;
  winsA: number;
  draws: number;
  winsB: number;
}

export interface Results {
  date: string;
  movetimeMs: number;
  gamesPerPair: number;
  engines: EngineResult[];
  pairs: PairResult[];
}

export const RESULTS = raw as Results;

const byId = new Map(RESULTS.engines.map((e) => [e.id, e]));

export function resultFor(id: string): EngineResult | undefined {
  return byId.get(id);
}

/** Elo relativo, o -1 si el motor no jugó el torneo. */
export function eloOf(id: string): number {
  return byId.get(id)?.elo ?? -1;
}

export const MAX_ELO = Math.max(...RESULTS.engines.map((e) => e.elo));

/** Ordena de más fuerte a más débil según el torneo, el mismo orden que la lista de motores. */
export function byStrength<T>(items: T[], id: (t: T) => string): T[] {
  return [...items].sort((x, y) => eloOf(id(y)) - eloOf(id(x)));
}

export function pairResult(a: string, b: string): PairResult | undefined {
  const p = RESULTS.pairs.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
  if (!p || p.a === a) return p;
  return { a, b, winsA: p.winsB, draws: p.draws, winsB: p.winsA };
}
