#include "engines/mcts.h"

#include <algorithm>
#include <cmath>

#include "core/movegen.h"
#include "engines/eval_classic.h"

namespace chess {

namespace {

constexpr int kDefaultMovetimeMs = 1000;
constexpr float kEvalScale = 400.0f;  // la misma escala convierte evaluación <-> probabilidad

// Centipeones -> probabilidad de ganar (0..1), y la inversa
float toProbability(int cp) { return 1.0f / (1.0f + std::exp(-float(cp) / kEvalScale)); }

int toCentipawns(float p) {
    p = std::clamp(p, 0.001f, 0.999f);
    return int(kEvalScale * std::log(p / (1.0f - p)));
}

}  // namespace

// Comprueba si la posición es final (mate, ahogado o tablas por regla). El valor devuelto es
// desde el punto de vista del jugador que acaba de mover.
float MctsEngine::evaluateTerminal(const Position& pos, uint8_t& terminal) const {
    terminal = 0;
    if (pos.isRepetition(1) || pos.isFiftyMoveDraw() || pos.hasInsufficientMaterial()) {
        terminal = 2;
        return 0.5f;
    }
    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) {
        terminal = pos.inCheck() ? 1 : 2;  // mate: gana quien movió
        return pos.inCheck() ? 1.0f : 0.5f;
    }
    return 0.0f;
}

// UCB1: explotación (valor medio) + exploración (visitas relativas). Los hijos sin visitar van primero.
int MctsEngine::selectChild(const Node& node) const {
    const float logParent = std::log(float(node.visits) + 1.0f);
    int best = node.firstChild;
    float bestScore = -1e9f;
    for (int i = node.firstChild; i < node.firstChild + node.numChildren; ++i) {
        const Node& c = nodes_[i];
        if (c.visits == 0) return i;
        if (c.terminal == 1) return i;  // mate inmediato: siempre lo explota
        const float q = c.value / float(c.visits);
        const float score = q + kExploration * std::sqrt(logParent / float(c.visits));
        if (score > bestScore) {
            bestScore = score;
            best = i;
        }
    }
    return best;
}

// Crea los hijos de un nodo. Devuelve false si el árbol está lleno.
bool MctsEngine::expand(Position& pos, int nodeIndex) {
    MoveList moves;
    generateLegal(pos, moves);
    if (int(nodes_.size() + moves.size()) > kMaxNodes) return false;

    // Las capturas se visitan antes: mejores primeras estimaciones
    std::stable_partition(moves.begin(), moves.end(), [](Move m) { return m.isCapture() || m.isPromotion(); });
    std::shuffle(std::find_if(moves.begin(), moves.end(), [](Move m) { return !m.isCapture() && !m.isPromotion(); }),
                 moves.end(), rng_);

    const int first = int(nodes_.size());
    for (Move m : moves) {
        Node child;
        child.move = m.raw();
        nodes_.push_back(child);
    }
    nodes_[nodeIndex].firstChild = first;
    nodes_[nodeIndex].numChildren = uint16_t(moves.size());
    return true;
}

// Simulación corta: jugadas aleatorias con preferencia por capturas, y al final la evaluación
// clásica convertida en probabilidad. Devuelve el valor para quien movió a la posición inicial.
float MctsEngine::rollout(Position& pos) {
    const Color mover = ~pos.sideToMove();
    Move played[kRolloutPlies];
    int n = 0;
    float result = -1.0f;

    for (; n < kRolloutPlies; ++n) {
        MoveList moves;
        generateLegal(pos, moves);
        if (moves.empty()) {
            // El bando al turno no tiene jugadas: mate (pierde) o ahogado
            const bool moverWins = pos.inCheck() && pos.sideToMove() != mover;
            const bool moverLoses = pos.inCheck() && pos.sideToMove() == mover;
            result = moverWins ? 1.0f : moverLoses ? 0.0f : 0.5f;
            break;
        }
        if (pos.isFiftyMoveDraw() || pos.hasInsufficientMaterial()) {
            result = 0.5f;
            break;
        }

        // Con probabilidad 2/3 se juega la captura más jugosa (MVV-LVA); si no, una jugada al azar
        Move choice = moves[std::uniform_int_distribution<std::size_t>(0, moves.size() - 1)(rng_)];
        if (std::uniform_int_distribution<int>(0, 2)(rng_) != 0) {
            int bestGain = 0;
            for (Move m : moves) {
                if (!m.isCapture()) continue;
                const PieceType victim = m.isEnPassant() ? PAWN : typeOf(pos.pieceOn(m.to()));
                const int gain = eval::kPieceValue[victim] * 10 - eval::kPieceValue[typeOf(pos.pieceOn(m.from()))];
                if (gain > bestGain) {
                    bestGain = gain;
                    choice = m;
                }
            }
        }
        pos.makeMove(choice);
        played[n] = choice;
    }

    if (result < 0.0f) {
        const float p = toProbability(eval::evaluate(pos));  // para el bando al turno
        result = pos.sideToMove() == mover ? p : 1.0f - p;
    }
    for (int i = n - 1; i >= 0; --i) pos.unmakeMove(played[i]);
    return result;
}

int MctsEngine::bestChild() const {
    const Node& root = nodes_[0];
    int best = root.firstChild;
    for (int i = root.firstChild; i < root.firstChild + root.numChildren; ++i) {
        if (nodes_[i].terminal == 1) return i;
        if (nodes_[i].visits > nodes_[best].visits) best = i;
    }
    return best;
}

void MctsEngine::report(const Position& pos, const InfoCallback& onInfo, uint64_t iterations, int maxDepth) const {
    if (!onInfo || nodes_[0].numChildren == 0) return;
    SearchInfo info;
    info.nodes = iterations;
    info.timeMs = clock_.elapsedMs();
    info.seldepth = maxDepth;

    const int best = bestChild();
    const Node& b = nodes_[best];
    if (b.terminal == 1) info.score = kMateScore - 1;
    else info.score = b.visits ? toCentipawns(b.value / float(b.visits)) : 0;

    // Variante principal: seguir el hijo más visitado
    int idx = best;
    while (idx >= 0) {
        info.pv.push_back(Move::fromRaw(nodes_[idx].move));
        const Node& n = nodes_[idx];
        if (n.numChildren == 0 || n.visits < 2) break;
        int next = n.firstChild;
        for (int i = n.firstChild; i < n.firstChild + n.numChildren; ++i)
            if (nodes_[i].visits > nodes_[next].visits) next = i;
        if (nodes_[next].visits == 0) break;
        idx = next;
    }
    info.depth = int(info.pv.size());
    (void)pos;
    onInfo(info);
}

Move MctsEngine::search(Position& pos, const SearchLimits& limitsIn, const InfoCallback& onInfo) {
    SearchLimits limits = limitsIn;
    if (!limits.movetimeMs && !limits.nodes) limits.movetimeMs = kDefaultMovetimeMs;
    stopRequested_ = false;
    clock_.start(limits);

    nodes_.clear();
    nodes_.reserve(1 << 16);
    nodes_.push_back(Node{});
    if (!expand(pos, 0) || nodes_[0].numChildren == 0) return Move::none();

    // Mate en una: no hace falta simular nada
    for (int i = 1; i <= nodes_[0].numChildren; ++i) {
        const Move m = Move::fromRaw(nodes_[i].move);
        pos.makeMove(m);
        uint8_t terminal;
        evaluateTerminal(pos, terminal);
        pos.unmakeMove(m);
        if (terminal == 1) {
            nodes_[i].terminal = 1;
            nodes_[i].visits = 1;
            nodes_[i].value = 1.0f;
            report(pos, onInfo, 0, 1);
            return m;
        }
    }
    if (nodes_[0].numChildren == 1) {
        report(pos, onInfo, 0, 1);
        return Move::fromRaw(nodes_[1].move);
    }

    std::vector<int> path;
    std::vector<Move> moves;
    uint64_t iterations = 0;
    int maxDepth = 0;
    int lastReport = 0;
    bool treeFull = false;

    while (true) {
        if ((iterations & 127) == 0) {
            if (clock_.outOfTime() || stopRequested_) break;
            const int t = clock_.elapsedMs();
            if (t - lastReport >= 200) {
                report(pos, onInfo, iterations, maxDepth);
                lastReport = t;
            }
        }
        if (clock_.outOfNodes(iterations)) break;
        ++iterations;

        // 1) Selección
        path.clear();
        moves.clear();
        int idx = 0;
        path.push_back(0);
        while (nodes_[idx].numChildren > 0 && !nodes_[idx].terminal) {
            idx = selectChild(nodes_[idx]);
            const Move m = Move::fromRaw(nodes_[idx].move);
            pos.makeMove(m);
            moves.push_back(m);
            path.push_back(idx);
        }
        maxDepth = std::max(maxDepth, int(moves.size()));

        // 2) Expansión y 3) simulación
        float value;
        Node& leaf = nodes_[idx];
        if (leaf.terminal) {
            value = leaf.terminal == 1 ? 1.0f : 0.5f;
        } else {
            uint8_t terminal;
            const float tv = evaluateTerminal(pos, terminal);
            if (terminal) {
                leaf.terminal = terminal;
                value = tv;
            } else if (leaf.visits == 0 || treeFull) {
                value = rollout(pos);  // primera visita: simular sin expandir (ahorra memoria)
            } else {
                if (!expand(pos, idx)) treeFull = true;
                if (treeFull || nodes_[idx].numChildren == 0) {
                    value = rollout(pos);
                } else {
                    const int child = nodes_[idx].firstChild;
                    const Move m = Move::fromRaw(nodes_[child].move);
                    pos.makeMove(m);
                    moves.push_back(m);
                    path.push_back(child);
                    value = rollout(pos);
                }
            }
        }

        // 4) Retropropagación: el valor se invierte en cada nivel
        for (int i = int(path.size()) - 1; i >= 0; --i) {
            Node& n = nodes_[path[i]];
            n.visits++;
            n.value += value;
            value = 1.0f - value;
        }
        for (int i = int(moves.size()) - 1; i >= 0; --i) pos.unmakeMove(moves[i]);
    }

    report(pos, onInfo, iterations, maxDepth);
    return Move::fromRaw(nodes_[bestChild()].move);
}

}  // namespace chess
