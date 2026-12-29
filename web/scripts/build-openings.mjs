// Genera src/data/openings.json a partir de la lista de aperturas de lichess (scripts/openings/*.tsv,
// dominio público / CC0: https://github.com/lichess-org/chess-openings).
//
// Cada línea se reproduce con el módulo de reglas propio (WebAssembly) para obtener la posición a la que
// llega. El resultado asocia cada posición (FEN sin contadores ni casilla al paso) con su código ECO y su
// nombre; las posiciones intermedias que no tienen nombre propio se guardan con 0 para saber que siguen
// siendo teoría ("de libro").
//
// Uso: node scripts/build-openings.mjs   (requiere haber compilado el módulo WebAssembly)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wasmDir = join(root, 'src', 'wasm');

// Emscripten pide el .wasm con fetch: en Node se lee del disco
globalThis.fetch = async (url) =>
  new Response(readFileSync(new URL(url)), { headers: { 'content-type': 'application/wasm' } });
const createRules = (await import(pathToFileURL(join(wasmDir, 'chess_rules.js')).href)).default;
const rules = await createRules({ locateFile: (f) => pathToFileURL(join(wasmDir, f)).href });

/** La misma clave que usa la web (src/game/openings.ts): tablero, turno y enroques. */
const keyOf = (fen) => fen.split(' ').slice(0, 3).join(' ');
const clean = (san) => san.replace(/[+#]/g, '');

const named = new Map();
const book = new Set();
let lines = 0;
for (const letter of 'abcde') {
  const rows = readFileSync(join(root, 'scripts', 'openings', `${letter}.tsv`), 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const game = new rules.Game();
    const sans = pgn.split(/\s+/).filter((tok) => !/^\d+\.+$/.test(tok));
    for (const san of sans) {
      const legal = JSON.parse(game.legalMoves());
      const move = legal.find((m) => clean(m.san) === clean(san));
      if (!move) throw new Error(`${eco} ${name}: jugada ilegal ${san}`);
      game.play(move.uci);
      book.add(keyOf(game.fen()));
    }
    const key = keyOf(game.fen());
    // Si dos líneas llegan a la misma posición se queda la primera (la lista va de lo general a lo concreto)
    if (!named.has(key)) named.set(key, [eco, name]);
    game.delete();
    lines++;
  }
}

const out = {};
for (const key of book) out[key] = named.get(key) ?? 0;
for (const [key, value] of named) out[key] = value;
writeFileSync(join(root, 'src', 'data', 'openings.json'), JSON.stringify(out));
console.log(`${lines} líneas · ${named.size} posiciones con nombre · ${Object.keys(out).length} posiciones de libro`);
