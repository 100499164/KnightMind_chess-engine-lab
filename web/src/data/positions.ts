// Posiciones de entrenamiento. Los objetivos se han comprobado con el motor NNUE
// (`chess_cli search nnue --fen ...`): mates forzados y finales ganados con juego correcto.

export interface TrainingPosition {
  id: string;
  group: 'Finales' | 'Táctica' | 'Aperturas';
  title: string;
  goal: string;
  /** Posición de partida, o jugadas UCI desde la inicial (aperturas). */
  fen?: string;
  moves?: string;
}

export const TRAINING_POSITIONS: TrainingPosition[] = [
  { id: 'kqk', group: 'Finales', title: 'Rey y dama contra rey', goal: 'Da mate: empuja al rey rival hacia el borde.', fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1' },
  { id: 'krk', group: 'Finales', title: 'Rey y torre contra rey', goal: 'Da mate con la torre y la ayuda del rey.', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1' },
  { id: 'kbbk', group: 'Finales', title: 'Los dos alfiles', goal: 'Da mate con los dos alfiles: es más difícil de lo que parece.', fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1' },
  { id: 'opposition', group: 'Finales', title: 'La oposición', goal: 'Corona el peón: gana la oposición con el rey.', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1' },
  { id: 'lucena', group: 'Finales', title: 'Posición de Lucena', goal: 'Corona el peón: construye «el puente» con la torre.', fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1' },
  { id: 'backrank', group: 'Táctica', title: 'Mate de pasillo', goal: 'Mate en 1.', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1' },
  { id: 'mate2', group: 'Táctica', title: 'Caballo y alfil', goal: 'Mate en 2.', fen: 'r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1' },
  { id: 'mate3', group: 'Táctica', title: 'Sacrificio de dama', goal: 'Mate en 3.', fen: 'r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 1' },
  { id: 'greek', group: 'Táctica', title: 'El regalo griego', goal: 'Ataca al rey enroscado: sacrifica en h7.', fen: 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1' },
  { id: 'italian', group: 'Aperturas', title: 'Apertura italiana', goal: 'Desarrollo rápido y presión sobre f7.', moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5' },
  { id: 'ruy', group: 'Aperturas', title: 'Apertura española', goal: 'La Ruy López: presión sobre el caballo de c6.', moves: 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6' },
  { id: 'najdorf', group: 'Aperturas', title: 'Siciliana Najdorf', goal: 'Juego asimétrico y afilado.', moves: 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6' },
  { id: 'qgd', group: 'Aperturas', title: 'Gambito de dama declinado', goal: 'Centro sólido y lucha por e4.', moves: 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6' },
  { id: 'french', group: 'Aperturas', title: 'Defensa francesa', goal: 'Cadena de peones y contraataque en el centro.', moves: 'e2e4 e7e6 d2d4 d7d5' },
  { id: 'carokann', group: 'Aperturas', title: 'Defensa Caro-Kann', goal: 'Una defensa sólida contra 1.e4.', moves: 'e2e4 c7c6 d2d4 d7d5' },
  { id: 'kid', group: 'Aperturas', title: 'India de rey', goal: 'Las negras ceden el centro para atacarlo después.', moves: 'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6' },
];
