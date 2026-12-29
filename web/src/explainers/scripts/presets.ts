// Posiciones de ejemplo compartidas por los guiones; cada motor elige las que mejor lo retratan.
import { t } from '../../i18n';
import { START_FEN } from '../../engine/rules';
import type { Preset } from '../studio';

const p = t.explain.presets;

export const PRESETS = {
  start: { label: p.start, fen: START_FEN },
  italian: { label: p.italian, moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5' },
  backrank: { label: p.backrank, fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' },
  najdorf: { label: p.najdorf, moves: 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6' },
  greek: { label: p.greek, fen: 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1' },
  bait: { label: p.bait, fen: '4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1' },
  hanging: { label: p.hanging, fen: 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/2N5/PPPP1PPP/R1BQKBNR b KQkq - 2 3' },
  mate2: { label: p.mate2, fen: 'r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1' },
  mate3: { label: p.mate3, fen: 'r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 1' },
  rook: { label: p.rook, fen: '8/5k2/8/3R4/8/2K5/6r1/8 w - - 0 1' },
} satisfies Record<string, Preset>;
