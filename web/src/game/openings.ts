// Aperturas con nombre, de la lista de lichess (dominio público / CC0), generada por
// scripts/build-openings.mjs. La tabla pesa ~90 KB comprimida, así que se carga solo cuando hace falta.

/** [código ECO, nombre] para posiciones con nombre propio; 0 para posiciones intermedias de teoría. */
export type OpeningEntry = [string, string] | 0;
export type OpeningTable = Record<string, OpeningEntry>;

export interface Opening {
  eco: string;
  name: string;
}

export interface BookInfo {
  /** Cuántas jugadas desde el principio siguen la teoría. */
  bookPlies: number;
  /** La apertura con nombre más concreta que alcanza la partida (o null). */
  opening: Opening | null;
}

let table: Promise<OpeningTable> | null = null;

/** Carga la tabla una sola vez (en un fragmento aparte del bundle). */
export function loadOpenings(): Promise<OpeningTable> {
  table ??= import('../data/openings.json').then((m) => m.default as unknown as OpeningTable);
  return table;
}

/** Tablero, turno y enroques: la misma clave que usa el script que genera la tabla. */
export const positionKey = (fen: string) => fen.split(' ').slice(0, 3).join(' ');

/**
 * Teoría de una partida. `fens[0]` es la posición inicial y `fens[k]` la posición tras k jugadas. Solo hay
 * teoría si la partida empieza en la posición normal.
 */
export function bookInfo(openings: OpeningTable, fens: string[], standardStart: boolean): BookInfo {
  if (!standardStart) return { bookPlies: 0, opening: null };
  let bookPlies = 0;
  while (bookPlies + 1 < fens.length && openings[positionKey(fens[bookPlies + 1])] !== undefined) bookPlies++;
  // La más concreta: la última posición con nombre (también si la partida volvió a la teoría por transposición)
  let opening: Opening | null = null;
  for (let k = 1; k < fens.length && k <= 40; k++) {
    const entry = openings[positionKey(fens[k])];
    if (entry) opening = { eco: entry[0], name: entry[1] };
  }
  return { bookPlies, opening };
}
