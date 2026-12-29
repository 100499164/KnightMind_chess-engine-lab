// Problemas tácticos: los saca `chess_cli puzzles` de partidas entre los motores (web/src/data/puzzles.json).
// Aquí está la lógica sin interfaz: elegir el siguiente problema, comprobar jugadas y llevar la puntuación
// del usuario (Elo contra la dificultad estimada de cada problema), guardada en el navegador.

export type Theme = 'mate' | 'fork' | 'sacrifice' | 'promotion' | 'endgame' | 'material';
export const THEMES: Theme[] = ['mate', 'fork', 'sacrifice', 'endgame', 'material', 'promotion'];

export type Difficulty = 'easier' | 'normal' | 'harder';
export const DIFFICULTIES: Difficulty[] = ['easier', 'normal', 'harder'];
const DIFFICULTY_SHIFT: Record<Difficulty, number> = { easier: -300, normal: 0, harder: 300 };

export interface Puzzle {
  id: number;
  /** Posición antes de la jugada del rival que abre el problema. */
  fen: string;
  /** UCI: moves[0] la juega el rival; después alternan quien resuelve (índices impares) y el rival. */
  moves: string[];
  rating: number;
  themes: Theme[];
}

export interface PuzzleStats {
  rating: number;
  streak: number;
  bestStreak: number;
  played: number;
  solved: number[]; // ids resueltos a la primera
}

export const START_RATING = 1000;
const K = 32;
const STORAGE_KEY = 'km-puzzles';

export async function loadPuzzles(): Promise<Puzzle[]> {
  const data = await import('../data/puzzles.json');
  return (data.default ?? data).puzzles as Puzzle[];
}

/** Jugadas que hace quien resuelve (las de índice impar). */
export const solverMoves = (p: Puzzle) => Math.floor(p.moves.length / 2);

/** Nueva puntuación tras un problema: Elo con K = 32 contra la dificultad del problema. */
export function updateRating(rating: number, puzzleRating: number, solved: boolean): number {
  const expected = 1 / (1 + 10 ** ((puzzleRating - rating) / 400));
  return Math.round(rating + K * ((solved ? 1 : 0) - expected));
}

/**
 * ¿Es buena la jugada `uci` en el paso `step` (índice en moves)? Vale la de la solución y, si da mate,
 * cualquier otra que también lo dé (en un mate en uno puede haber varias y todas son correctas).
 */
export function isCorrect(p: Puzzle, step: number, uci: string, givesMate: boolean): boolean {
  return uci === p.moves[step] || givesMate;
}

/**
 * Elige el siguiente problema: del tema pedido, no resuelto ya, y entre los más cercanos a la puntuación
 * del usuario desplazada según la dificultad. `random` en [0, 1) para poder probarlo.
 */
export function pickPuzzle(
  puzzles: Puzzle[],
  stats: PuzzleStats,
  theme: Theme | 'all',
  difficulty: Difficulty,
  exclude: number | null = null,
  random: () => number = Math.random,
): Puzzle | null {
  const ofTheme = puzzles.filter((p) => (theme === 'all' || p.themes.includes(theme)) && p.id !== exclude);
  if (!ofTheme.length) return null;
  const fresh = ofTheme.filter((p) => !stats.solved.includes(p.id));
  const pool = fresh.length ? fresh : ofTheme;
  const target = stats.rating + DIFFICULTY_SHIFT[difficulty];
  const nearest = [...pool].sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 8);
  return nearest[Math.floor(random() * nearest.length)];
}

export function emptyStats(): PuzzleStats {
  return { rating: START_RATING, streak: 0, bestStreak: 0, played: 0, solved: [] };
}

export function loadStats(storage: Pick<Storage, 'getItem'> = localStorage): PuzzleStats {
  try {
    const raw = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw.rating !== 'number') return emptyStats();
    return {
      rating: raw.rating,
      streak: Number(raw.streak) || 0,
      bestStreak: Number(raw.bestStreak) || 0,
      played: Number(raw.played) || 0,
      solved: Array.isArray(raw.solved) ? raw.solved.filter((n: unknown) => typeof n === 'number') : [],
    };
  } catch {
    return emptyStats();
  }
}

export function saveStats(stats: PuzzleStats, storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    /* sin almacenamiento la puntuación dura lo que la pestaña */
  }
}

/** Apunta el resultado de un problema (una sola vez por problema: el primer fallo ya cuenta). */
export function recordResult(stats: PuzzleStats, p: Puzzle, solved: boolean): { stats: PuzzleStats; delta: number } {
  const rating = updateRating(stats.rating, p.rating, solved);
  const streak = solved ? stats.streak + 1 : 0;
  return {
    delta: rating - stats.rating,
    stats: {
      rating,
      streak,
      bestStreak: Math.max(stats.bestStreak, streak),
      played: stats.played + 1,
      solved: solved && !stats.solved.includes(p.id) ? [...stats.solved, p.id] : stats.solved,
    },
  };
}
