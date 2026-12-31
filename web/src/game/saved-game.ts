// Partida en curso guardada en el navegador, para que recargar o cerrar la pestaña no la pierda.
// Se guarda lo mínimo para reconstruirla: la configuración, las jugadas (UCI), las evaluaciones que
// ya se mostraron en la gráfica, el tiempo de cada reloj y las pistas que quedan.
import type { GameConfig } from '../app';
import type { WhiteEval } from '../ui/analysis';

export interface SavedGame {
  v: 1;
  config: GameConfig;
  moves: string[];
  evals: (WhiteEval | null)[];
  clock: { white: number; black: number } | null;
  hintsLeft: number;
}

export const SAVED_GAME_KEY = 'km-current-game';

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

const isPlayer = (p: unknown): boolean => {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return o.kind === 'human' || (o.kind === 'engine' && typeof o.engine === 'string' && typeof o.movetimeMs === 'number');
};

const isEval = (e: unknown): boolean =>
  e === null ||
  (!!e && typeof e === 'object' && typeof (e as WhiteEval).cp === 'number' && ((e as WhiteEval).mate === null || typeof (e as WhiteEval).mate === 'number'));

/** Lee una partida guardada; devuelve null si falta, está corrupta o es de una versión anterior. */
export function parseSavedGame(raw: string | null): SavedGame | null {
  if (!raw) return null;
  let g: Partial<SavedGame>;
  try {
    g = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!g || g.v !== 1 || !g.config || typeof g.config !== 'object') return null;
  const c = g.config;
  if (!isPlayer(c.white) || !isPlayer(c.black) || typeof c.startFen !== 'string' || !c.settings) return null;
  if (!Array.isArray(g.moves) || !g.moves.every((m) => typeof m === 'string' && UCI.test(m))) return null;
  if (!Array.isArray(g.evals) || g.evals.length !== g.moves.length || !g.evals.every(isEval)) return null;
  if (g.clock !== null && (typeof g.clock?.white !== 'number' || typeof g.clock?.black !== 'number')) return null;
  if (typeof g.hintsLeft !== 'number') return null;
  return g as SavedGame;
}

export function loadSavedGame(storage: Pick<Storage, 'getItem'> = localStorage): SavedGame | null {
  try {
    return parseSavedGame(storage.getItem(SAVED_GAME_KEY));
  } catch {
    return null;
  }
}

export function saveGame(game: SavedGame, storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(SAVED_GAME_KEY, JSON.stringify(game));
  } catch {
    /* sin espacio o sin almacenamiento: la partida sigue, solo que no sobrevivirá a una recarga */
  }
}

export function clearSavedGame(storage: Pick<Storage, 'removeItem'> = localStorage) {
  try {
    storage.removeItem(SAVED_GAME_KEY);
  } catch {
    /* nada que borrar */
  }
}
