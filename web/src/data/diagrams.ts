// Un diagrama por motor para la lista de motores: la posición que mejor lo retrata y la jugada que hace
// en ella. Las jugadas son las que eligen los propios motores (búsqueda de 1,5 s en el módulo WebAssembly,
// o su explicador en el caso de Greedy, la red de intuición y Cazamates); el texto está en i18n
// (`t.engines.diagrams`).
import type { DiagramArrow } from '../ui/diagram';

export interface EngineDiagram {
  fen: string;
  arrows: DiagramArrow[];
  /** Flechas para el diagrama pequeño de la lista, si las de la ficha son demasiadas para ese tamaño. */
  mini?: DiagramArrow[];
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ITALIAN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const NAJDORF = 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6';
const GREEK = 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1';

export const DIAGRAMS: Record<string, EngineDiagram> = {
  random: {
    fen: START,
    arrows: [
      { uci: 'g2g4', kind: 'any' },
      { uci: 'b1a3', kind: 'any' },
      { uci: 'h2h3', kind: 'any' },
      { uci: 'e2e4', kind: 'any' },
    ],
  },
  greedy: {
    fen: '4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1',
    arrows: [
      { uci: 'd1d5', kind: 'best' },
      { uci: 'e6d5', kind: 'reply' },
    ],
  },
  policy: {
    fen: ITALIAN,
    arrows: [
      { uci: 'e1g1', kind: 'best', weight: 1.3 },
      { uci: 'b1c3', kind: 'any', weight: 1.05 },
      { uci: 'd2d3', kind: 'any', weight: 0.45 },
    ],
  },
  minimax: { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', arrows: [{ uci: 'a1a8', kind: 'best' }] },
  mcts: { fen: NAJDORF, arrows: [{ uci: 'c1g5', kind: 'best' }] },
  alphazero: { fen: NAJDORF, arrows: [{ uci: 'f1c4', kind: 'best' }] },
  pns: {
    fen: 'r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 1',
    arrows: [
      { uci: 'c3h8', kind: 'best', label: '1' },
      { uci: 'e7f6', kind: 'best', label: '2' },
      { uci: 'e1e8', kind: 'best', label: '3' },
    ],
    // En pequeño, tres flechas cruzadas no se leen: solo el sacrificio que abre el mate
    mini: [{ uci: 'c3h8', kind: 'best' }],
  },
  alphabeta: { fen: GREEK, arrows: [{ uci: 'd3h7', kind: 'best' }] },
  evolved: {
    fen: GREEK,
    arrows: [
      { uci: 'e1g1', kind: 'best' },
      { uci: 'd3h7', kind: 'any' },
    ],
  },
  nnue: { fen: ITALIAN, arrows: [{ uci: 'e1g1', kind: 'best' }] },
};
