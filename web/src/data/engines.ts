// Contenido editorial de cada motor: lo que se muestra en la página de inicio y en su ficha.
// Las cifras se han medido con `chess_cli search` y `chess_cli match` (ver README).

export interface EngineFact {
  label: string;
  value: string;
}

export interface EngineContent {
  id: string;
  name: string;
  /** Una frase: la idea del motor. */
  tagline: string;
  /** Párrafos de la ficha. */
  body: string[];
  /** Pseudo-código corto del bucle principal. */
  pseudo: string;
  facts: EngineFact[];
  strong: string;
  weak: string;
}

export const ENGINE_CONTENT: EngineContent[] = [
  {
    id: 'random',
    name: 'Aleatorio',
    tagline: 'Ni piensa ni evalúa: elige cualquier jugada legal.',
    body: [
      'Es la línea de base de cualquier experimento: genera todas las jugadas legales y escoge una al azar con probabilidad uniforme.',
      'Sirve para comprobar que el generador de jugadas es correcto (nunca juega nada ilegal) y como primer rival para quien empieza.',
    ],
    pseudo: `moves = legal_moves(pos)
return moves[random(0, len(moves))]`,
    facts: [
      { label: 'Búsqueda', value: 'Ninguna' },
      { label: 'Evaluación', value: 'Ninguna' },
      { label: 'Tiempo por jugada', value: 'Instantáneo' },
    ],
    strong: 'Imprevisible.',
    weak: 'Regala material en casi todas las jugadas.',
  },
  {
    id: 'greedy',
    name: 'Greedy',
    tagline: 'Mira una sola jugada: da mate si puede y si no captura lo más valioso.',
    body: [
      'Un algoritmo voraz: maximiza la ganancia inmediata sin mirar la respuesta del rival. Si alguna jugada da mate la juega; si no, captura la pieza de más valor disponible.',
      'Es el ejemplo perfecto del horizonte de un solo ply: captura un peón defendido con la dama y la pierde a la jugada siguiente.',
    ],
    pseudo: `for m in legal_moves(pos):
    if gives_mate(m): return m
return argmax(legal_moves(pos),
              λm: material(pos.play(m)) + noise)`,
    facts: [
      { label: 'Profundidad', value: '1 ply' },
      { label: 'Evaluación', value: 'Material capturado' },
      { label: 'Tiempo por jugada', value: 'Instantáneo' },
    ],
    strong: 'Nunca deja pasar una pieza colgada ni un mate en una.',
    weak: 'No ve ninguna amenaza del rival.',
  },
  {
    id: 'minimax',
    name: 'Minimax',
    tagline: 'Explora todas las variantes hasta una profundidad fija.',
    body: [
      'El algoritmo clásico de la teoría de juegos: cada bando elige la jugada que maximiza su evaluación suponiendo que el rival hará lo mismo. Aquí se implementa como negamax, sin ninguna poda.',
      'Recorre unos diez millones de nodos por segundo, pero el árbol crece como b^d (unas 35 jugadas por posición), así que solo llega a 3 plies. Sufre el efecto horizonte: no ve lo que ocurre justo después de su última jugada.',
    ],
    pseudo: `def negamax(pos, depth):
    if depth == 0: return evaluate(pos)
    best = -inf
    for m in legal_moves(pos):
        best = max(best, -negamax(pos.play(m), depth - 1))
    return best`,
    facts: [
      { label: 'Profundidad', value: '3 plies' },
      { label: 'Velocidad (nativo)', value: '≈ 9,8 M nodos/s' },
      { label: 'Evaluación', value: 'Clásica (material + tablas)' },
    ],
    strong: 'Táctica a corto plazo exacta dentro de su horizonte.',
    weak: 'Profundidad muy limitada: el coste es exponencial.',
  },
  {
    id: 'mcts',
    name: 'MCTS',
    tagline: 'Cientos de miles de simulaciones cortas guían un árbol asimétrico.',
    body: [
      'Monte Carlo Tree Search no recorre todas las variantes: construye un árbol que crece hacia las jugadas prometedoras. Cada iteración selecciona un camino con UCB1, expande un nodo, simula y propaga el resultado.',
      'Las simulaciones son de solo dos jugadas con preferencia por las capturas, y después la evaluación clásica se convierte en probabilidad de ganar con una sigmoide. Con simulaciones largas y aleatorias jugaba peor: en ajedrez el azar destruye la información táctica.',
    ],
    pseudo: `repeat until time runs out:
    node = root
    while node.expanded:
        node = argmax(node.children, UCB1)
    value = sigmoid(evaluate(rollout(node, plies=2)))
    backpropagate(node, value)   # invierte en cada nivel
return most_visited(root.children)`,
    facts: [
      { label: 'Velocidad (nativo)', value: '≈ 700 k simulaciones/s' },
      { label: 'Exploración', value: 'UCB1, c = 1,0' },
      { label: 'Árbol', value: 'Hasta 2 M nodos' },
    ],
    strong: 'Estilo propio, muy distinto del alfa-beta; no necesita poda.',
    weak: 'Las simulaciones aleatorias ven mal la táctica forzada.',
  },
  {
    id: 'alphazero',
    name: 'AlphaZero-lite',
    tagline: 'MCTS guiado por una red neuronal de política y valor.',
    body: [
      'La idea de AlphaZero a escala de portátil: en vez de simular partidas, cada nodo nuevo se evalúa con una red residual convolucional. La cabeza de política da una probabilidad a cada jugada y la de valor estima quién gana.',
      'La búsqueda usa PUCT: explora más las jugadas que la red considera buenas. La red (6 bloques × 64 filtros, 529 k parámetros) se entrenó con 8 millones de posiciones de autojuego y acierta la jugada del motor de referencia en el 41,7 % de los casos. La inferencia es C++ propio con SIMD.',
      'Gana al MCTS clásico, pero cada evaluación cuesta lo que miles de nodos de alfa-beta: con unos 500 nodos por segundo no puede seguir el ritmo de los motores de búsqueda. El AlphaZero original compensaba esto con TPUs y una red mucho mayor.',
    ],
    pseudo: `def playout(node):
    while node.expanded:
        # PUCT: valor + prior de la red · exploración
        node = argmax(c, Q(c) + 2·P(c)·√N / (1 + N(c)))
    policy, value = resnet(node.position)  # 17 planos 8×8
    node.expand(priors=softmax(policy[legal]))
    backpropagate(node, value)`,
    facts: [
      { label: 'Red', value: 'ResNet 6 × 64 · 529 k parámetros' },
      { label: 'Pesos', value: 'float16 · 1 MB' },
      { label: 'Velocidad (nativo)', value: '≈ 580 posiciones/s' },
      { label: 'Entrenamiento', value: '8 M posiciones · 12 épocas' },
    ],
    strong: 'Juego posicional con muy pocos nodos; elige jugadas "humanas".',
    weak: 'Muy pocos nodos por segundo: pierde contra la búsqueda profunda.',
  },
  {
    id: 'alphabeta',
    name: 'Alpha-Beta',
    tagline: 'Búsqueda moderna con poda, profundización y tabla de transposición.',
    body: [
      'Negamax con poda alfa-beta y búsqueda de variante principal: si una jugada ya refuta la línea del rival, el resto no se mira. Con una buena ordenación de jugadas la poda reduce el árbol de b^d a unas b^(d/2) posiciones.',
      'Sobre esa base se acumulan las técnicas de los motores de competición: profundización iterativa con ventanas de aspiración, búsqueda de quiescencia para no cortar a mitad de un intercambio, tabla de transposición de 16 MB con Zobrist, null move, reducciones de jugadas tardías (LMR), poda de futilidad y ordenación por killers e historial.',
      'La evaluación es clásica y escrita a mano: material y tablas pieza-casilla interpoladas entre medio juego y final, pareja de alfiles, peones doblados y aislados, torres en columnas abiertas.',
    ],
    pseudo: `def search(pos, depth, α, β):
    if depth <= 0: return quiescence(pos, α, β)
    if tt.hit(pos, depth, α, β): return tt.score
    for m in ordered(legal_moves(pos)):  # TT, killers…
        d = depth - 1 - reduction(m)       # LMR
        score = -search(pos.play(m), d, -β, -α)
        if score >= β: return β            # poda
        α = max(α, score)
    return α`,
    facts: [
      { label: 'Velocidad (nativo)', value: '≈ 3–5 M nodos/s' },
      { label: 'Profundidad en 2 s', value: '≈ 20 plies' },
      { label: 'Navegador (WASM)', value: '≈ 2 M nodos/s' },
    ],
    strong: 'Táctica profunda y precisa.',
    weak: 'Su evaluación solo sabe lo que se le ha escrito a mano.',
  },
  {
    id: 'nnue',
    name: 'NNUE',
    tagline: 'La búsqueda alfa-beta con una red neuronal como evaluación.',
    body: [
      'NNUE (Efficiently Updatable Neural Network) es la técnica que usan los motores más fuertes del mundo. Cada posición se describe con 768 entradas (pieza × casilla) por bando; como una jugada solo cambia dos o tres entradas, la primera capa se actualiza de forma incremental en vez de recalcularse.',
      'La red (768 → 2 × 256 → 1, activación SCReLU) está cuantizada a enteros de 16 bits y se ejecuta con código C++ propio. Se entrenó en PyTorch en tres rondas: primero con 7,7 M posiciones de autojuego del Alpha-Beta clásico y después, dos veces, con partidas de la propia NNUE (7,8 M y 10 M posiciones). Cada ronda aprende de un maestro mejor que la anterior.',
      'Ya en la segunda ronda superó a su maestro, el Alpha-Beta clásico, usando exactamente la misma búsqueda. La tercera ronda gana a la segunda con un 71,5 % de los puntos (≈ +160 Elo).',
    ],
    pseudo: `def make_move(m):
    # solo cambian 2-3 de las 768 entradas
    acc += W[m.piece, m.to] - W[m.piece, m.from]

def evaluate():
    x = concat(acc[stm], acc[rival])
    return Σ clamp(x, 0, 1)² · w_out + b  # SCReLU`,
    facts: [
      { label: 'Red', value: '768 → 2 × 256 → 1 · SCReLU' },
      { label: 'Pesos', value: 'int16 · 386 KB' },
      { label: 'Velocidad (nativo)', value: '≈ 3 M nodos/s' },
      { label: 'Contra Alpha-Beta', value: '+27 =0 −3 · 90 %' },
    ],
    strong: 'Evaluación aprendida, más fina que la escrita a mano.',
    weak: 'Cada nodo es algo más caro que la evaluación clásica.',
  },
];

export function contentFor(id: string): EngineContent | undefined {
  return ENGINE_CONTENT.find((e) => e.id === id);
}
