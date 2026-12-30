// Engine pages in English. Figures were measured with `chess_cli search` and `chess_cli tournament`
// (see README).
import type { EngineContent } from './engines';

export const ENGINES_EN: EngineContent[] = [
  {
    id: 'random',
    name: 'Random',
    tagline: 'It neither thinks nor evaluates: it picks any legal move.',
    body: [
      'The baseline for any experiment: it generates every legal move and picks one uniformly at random.',
      'It is useful to check that the move generator is correct (it never plays anything illegal) and as a first opponent for beginners.',
    ],
    pseudo: `moves = legal_moves(pos)
return moves[random(0, len(moves))]`,
    facts: [
      { label: 'Search', value: 'None' },
      { label: 'Evaluation', value: 'None' },
      { label: 'Time per move', value: 'Instant' },
    ],
    strong: 'Unpredictable.',
    weak: 'Gives away material almost every move.',
  },
  {
    id: 'greedy',
    name: 'Greedy',
    tagline: 'Looks a single move ahead: mates if it can, otherwise grabs the most valuable piece.',
    body: [
      'A greedy algorithm: it maximises the immediate gain without looking at the reply. If any move mates, it plays it; otherwise it captures the most valuable piece available.',
      'It is the textbook example of a one-ply horizon: it takes a defended pawn with the queen and loses her on the next move.',
    ],
    pseudo: `for m in legal_moves(pos):
    if gives_mate(m): return m
return argmax(legal_moves(pos), λm: material(pos.play(m)) + noise)`,
    facts: [
      { label: 'Depth', value: '1 ply' },
      { label: 'Evaluation', value: 'Material captured' },
      { label: 'Time per move', value: 'Instant' },
    ],
    strong: 'Never misses a hanging piece or a mate in one.',
    weak: 'Sees none of the opponent’s threats.',
  },
  {
    id: 'policy',
    name: 'Intuition',
    tagline: 'The AlphaZero-lite network without search: it plays the first thing it sees.',
    body: [
      'The simplest experiment you can run with a policy network: evaluate the position once and play the move the network rates most likely. No tree, no calculation, no look at the reply.',
      'It plays like someone moving "at first sight". Because the network learned from millions of games, its moves usually make positional sense: it develops, takes the centre and castles. But it sees no tactic that needs calculation, so it hangs pieces as soon as the position gets complicated.',
      'Comparing it with AlphaZero-lite separates what the network brings from what the search brings: it is the same network, with exactly the same weights. In the tournament it loses all 30 games against it.',
    ],
    pseudo: `policy, value = resnet(pos)   # one evaluation
best = argmax(legal_moves(pos), λm: policy[m.from, m.to])
return best`,
    facts: [
      { label: 'Search', value: 'None · 1 evaluation' },
      { label: 'Network', value: 'AlphaZero-lite’s 6 × 64 ResNet' },
      { label: 'Time per move (native)', value: '≈ 2 ms' },
      { label: 'Against AlphaZero-lite', value: '+0 =0 −30' },
    ],
    strong: '"Natural" openings and plans without calculating anything.',
    weak: 'Blind to tactics, and it cannot finish games off: it draws 5 of 30 games against the random engine.',
  },
  {
    id: 'minimax',
    name: 'Minimax',
    tagline: 'Explores every line up to a fixed depth.',
    body: [
      'The classic game-theory algorithm: each side picks the move that maximises its evaluation, assuming the opponent does the same. Implemented here as negamax, with no pruning at all.',
      'It visits about ten million nodes per second, but the tree grows as b^d (around 35 moves per position), so it only reaches 3 plies. It suffers from the horizon effect: it cannot see what happens right after its last move.',
    ],
    pseudo: `def negamax(pos, depth):
    if depth == 0: return evaluate(pos)
    best = -inf
    for m in legal_moves(pos):
        best = max(best, -negamax(pos.play(m), depth - 1))
    return best`,
    facts: [
      { label: 'Depth', value: '3 plies' },
      { label: 'Speed (native)', value: '≈ 9.8 M nodes/s' },
      { label: 'Evaluation', value: 'Classical (material + tables)' },
    ],
    strong: 'Exact short-term tactics within its horizon.',
    weak: 'Very limited depth: the cost is exponential.',
  },
  {
    id: 'mcts',
    name: 'MCTS',
    tagline: 'Hundreds of thousands of short simulations guide an asymmetric tree.',
    body: [
      'Monte Carlo Tree Search does not walk every line: it builds a tree that grows towards the promising moves. Each iteration selects a path with UCB1, expands a node, simulates and backs the result up.',
      'Simulations are only two moves long and prefer captures; then the classical evaluation is turned into a winning probability with a sigmoid. With long random simulations it played worse: in chess, randomness destroys tactical information.',
    ],
    pseudo: `repeat until time runs out:
    node = root
    while node.expanded:
        node = argmax(node.children, UCB1)
    value = sigmoid(evaluate(rollout(node, plies=2)))
    backpropagate(node, value)   # flips at every level
return most_visited(root.children)`,
    facts: [
      { label: 'Speed (native)', value: '≈ 700 k simulations/s' },
      { label: 'Exploration', value: 'UCB1, c = 1.0' },
      { label: 'Tree', value: 'Up to 2 M nodes' },
    ],
    strong: 'A style of its own, very different from alpha-beta; it needs no pruning.',
    weak: 'Random simulations are poor at forcing tactics.',
  },
  {
    id: 'alphazero',
    name: 'AlphaZero-lite',
    tagline: 'MCTS guided by a policy and value neural network.',
    body: [
      'The AlphaZero idea at laptop scale: instead of simulating games, every new node is evaluated by a convolutional residual network. The policy head gives each move a probability and the value head estimates who is winning.',
      'The search uses PUCT: it explores the moves the network likes more. The network (6 blocks × 64 filters, 529 k parameters) was trained on 8 million self-play positions and matches the reference engine’s move 41.7% of the time. Inference is home-made C++ with SIMD.',
      'It beats classical MCTS, but each evaluation costs as much as thousands of alpha-beta nodes: at about 500 nodes per second it cannot keep up with the search engines. The original AlphaZero made up for this with TPUs and a much bigger network.',
    ],
    pseudo: `def playout(node):
    while node.expanded:
        # PUCT: value + network prior · exploration
        node = argmax(c, Q(c) + 2·P(c)·√N / (1 + N(c)))
    policy, value = resnet(node.position)  # 17 planes 8×8
    node.expand(priors=softmax(policy[legal]))
    backpropagate(node, value)`,
    facts: [
      { label: 'Network', value: 'ResNet 6 × 64 · 529 k parameters' },
      { label: 'Weights', value: 'float16 · 1 MB' },
      { label: 'Speed (native)', value: '≈ 580 positions/s' },
      { label: 'Training', value: '8 M positions · 12 epochs' },
    ],
    strong: 'Positional play with very few nodes; it picks "human" moves.',
    weak: 'Very few nodes per second: it loses to deep search.',
  },
  {
    id: 'pns',
    name: 'Mate Hunter',
    tagline: 'Proof-Number Search: it does not evaluate, it proves.',
    body: [
      'Proof-number search (Allis, 1994) answers a yes-or-no question: is there a forced mate? It builds an AND-OR tree: at OR nodes one working move is enough; at AND nodes every reply of the opponent has to work.',
      'Each node stores two numbers: the minimum number of leaves to prove to establish the mate (pn) and to refute it (dn). The search always expands the leaf that is "cheapest" to prove, so it follows forcing lines, with checks and few replies, and wastes no time on quiet ones.',
      'If it proves the mate within half its time, it plays it with absolute certainty and announces its exact length. Otherwise it plays classical Alpha-Beta for the rest of the time. It is a specialist: unbeatable at hunting short mates, a little weaker than Alpha-Beta elsewhere.',
    ],
    pseudo: `while root.pn != 0 and root.dn != 0:
    leaf = most_proving(root)  # OR: min pn · AND: min dn
    expand(leaf)               # pn/dn from mobility
    update_ancestors(leaf)     # OR: pn=min, dn=Σ
if root.pn == 0: return proof_move(root)
return alphabeta(pos)          # no proven mate`,
    facts: [
      { label: 'Tree', value: 'AND-OR · up to 1.5 M nodes' },
      { label: 'Training mate in 3', value: '192 nodes (Alpha-Beta: 23,285)' },
      { label: 'If there is no mate', value: 'Classical Alpha-Beta' },
      { label: 'Against Alpha-Beta', value: '+6 =12 −12' },
    ],
    strong: 'Finds and proves forced mates instantly.',
    weak: 'Spends half its time looking for mates that do not exist.',
  },
  {
    id: 'alphabeta',
    name: 'Alpha-Beta',
    tagline: 'Modern search with pruning, iterative deepening and a transposition table.',
    body: [
      'Negamax with alpha-beta pruning and principal variation search: once a move refutes the opponent’s line, the rest are not examined. With good move ordering, pruning shrinks the tree from b^d to about b^(d/2) positions.',
      'On top of that come the techniques of competition engines: iterative deepening with aspiration windows, quiescence search so it never stops in the middle of an exchange, a 16 MB Zobrist transposition table, null move, late move reductions (LMR), futility pruning, and killer and history ordering.',
      'The evaluation is classical and hand-written: material and piece-square tables interpolated between middlegame and endgame, the bishop pair, doubled and isolated pawns, rooks on open files.',
    ],
    pseudo: `def search(pos, depth, α, β):
    if depth <= 0: return quiescence(pos, α, β)
    if tt.hit(pos, depth, α, β): return tt.score
    for m in ordered(legal_moves(pos)):  # TT, killers…
        d = depth - 1 - reduction(m)       # LMR
        score = -search(pos.play(m), d, -β, -α)
        if score >= β: return β            # cut-off
        α = max(α, score)
    return α`,
    facts: [
      { label: 'Speed (native)', value: '≈ 3–5 M nodes/s' },
      { label: 'Depth in 2 s', value: '≈ 20 plies' },
      { label: 'Browser (WASM)', value: '≈ 2 M nodes/s' },
    ],
    strong: 'Deep, precise tactics.',
    weak: 'Its evaluation only knows what has been written into it by hand.',
  },
  {
    id: 'evolved',
    name: 'Evolved',
    tagline: 'An evaluation nobody wrote: natural selection found it.',
    body: [
      'The search is the same as Alpha-Beta’s. What changes is the evaluation: 45 weights (the value of each piece in the middlegame and endgame, the scale of the piece-square tables, the bishop pair, doubled, isolated and passed pawns, rooks on open files, mobility, king shelter and pressure on the king) that were not tuned by hand.',
      'A genetic algorithm starts from completely random genomes: in the first generation a queen may be worth less than a pawn. Every generation, each individual plays short games against six random opponents from the population; the top scorers are crossed (each weight comes from one of the two parents) and their children mutate with Gaussian noise. The two best pass on unchanged.',
      'Generation after generation, the population rediscovers on its own what chess players have known for centuries: the queen is worth much more than the rook, and the rook more than the minor pieces. The final genome (pawn 134, knight 517, bishop 565, rook 675, queen 1393) ends up beating classical Alpha-Beta, which uses the same search with the hand-written evaluation.',
    ],
    pseudo: `pop = [random_genome() for _ in range(48)]
for gen in range(200):
    # 6 random opponents, each opening with both colours
    fitness = play(pop, rivals=6, nodes=2500)
    children = []
    repeat 46 times:
        a, b = tournament(pop), tournament(pop)
        children.append(mutate(cross(a, b)))
    pop = best(pop, fitness, 2) + children  # the best 2 pass on unchanged`,
    facts: [
      { label: 'Genome', value: '45 integer weights' },
      { label: 'Evolution', value: '48 individuals · 200 generations' },
      { label: 'Starting point', value: 'Random weights' },
      { label: 'Speed (native)', value: '≈ 1.9 M nodes/s' },
      { label: 'Against Alpha-Beta', value: '+14 =8 −8 · 60%' },
    ],
    strong: 'No human bias: its values come only from playing.',
    weak: 'Evolution is noisy: some weights end up far from the optimum.',
  },
  {
    id: 'nnue',
    name: 'NNUE',
    tagline: 'Alpha-beta search with a neural network as its evaluation.',
    body: [
      'NNUE (Efficiently Updatable Neural Network) is the technique used by the strongest engines in the world. Each position is described by 768 inputs (piece × square) per side; since a move only changes two or three inputs, the first layer is updated incrementally instead of being recomputed.',
      'The network (768 → 2 × 256 → 1, SCReLU activation) is quantised to 16-bit integers and runs on home-made C++. It was trained in PyTorch in three rounds: first on 7.7 M self-play positions from classical Alpha-Beta and then, twice, on NNUE’s own games (7.8 M and 10 M positions). Each round learns from a better teacher than the last.',
      'Already in the second round it overtook its teacher, classical Alpha-Beta, using exactly the same search. The third round beats the second with 71.5% of the points (≈ +160 Elo).',
    ],
    pseudo: `def make_move(m):
    # only 2-3 of the 768 inputs change
    acc += W[m.piece, m.to] - W[m.piece, m.from]

def evaluate():
    x = concat(acc[stm], acc[rival])
    return Σ clamp(x, 0, 1)² · w_out + b  # SCReLU`,
    facts: [
      { label: 'Network', value: '768 → 2 × 256 → 1 · SCReLU' },
      { label: 'Weights', value: 'int16 · 386 KB' },
      { label: 'Speed (native)', value: '≈ 3 M nodes/s' },
      { label: 'Against Alpha-Beta', value: '+27 =0 −3 · 90%' },
    ],
    strong: 'A learned evaluation, finer than the hand-written one.',
    weak: 'Each node is somewhat more expensive than with the classical evaluation.',
  },
];
