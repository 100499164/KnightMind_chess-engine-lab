// Datos de las viñetas de «Cinco maneras de usarlo» en la portada. Todo sale de los propios motores (módulo
// WebAssembly en node), nada está inventado:
// - PLAY: la Italiana, con la pista que da NNUE (O-O) y su evaluación.
// - EVE: las diez primeras jugadas de NNUE (blancas) contra AlphaZero-lite a 800 ms por jugada, y la línea que
//   AlphaZero-lite calculaba en su última jugada.
// - OPERA: evaluación de NNUE (300 ms) tras cada jugada de la Partida de la Ópera (Morphy, 1858), en
//   centipeones para las blancas; 'M' marca un mate forzado a su favor. La página de análisis clasifica
//   16. Qb8+ (ply 31) como brillante.
// - PUZZLE: el primer problema de data/puzzles.json (copiado: importar el JSON cargaría los 300 en la portada).

export const PLAY = {
  fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  hint: 'e1g1',
  hintSan: 'O-O',
  evalCp: 10,
};

export const EVE = {
  white: 'nnue',
  black: 'alphazero',
  moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'd5', 'exd5', 'Nxd5'],
  nodes: 444,
  line: ['Bxc6+', 'bxc6', 'Nxe5'],
};

export const OPERA = {
  evals: [
    25, 17, 13, 13, 35, 29, 127, 115, 127, 108, 98, 129, 254, 284, 238, 117, 140, 161, 230, 346, 414, 414, 644, 714,
    959, 961, 1070, 1059, 2045, 2093, 'M', 'M', 'M', 'M',
  ] as (number | 'M')[],
  brilliantPly: 31,
  brilliantSan: '16. Qb8+',
};

export const PUZZLE = { fen: '1k1r1bQ1/pb1p3B/1p1pp3/8/P1P5/4PP1P/1P1KN1P1/6q1 b - - 1 23' };
