#include "engines/alphazero.h"

#include <algorithm>
#include <cmath>

#include "core/movegen.h"

namespace chess {

namespace {

constexpr int kDefaultMovetimeMs = 1000;

// Valor esperado en [-1, 1] -> centipeones (misma escala logística que la evaluación clásica)
int valueToCentipawns(float q) {
    q = std::clamp(q, -0.995f, 0.995f);
    return int(400.0f * std::log((1.0f + q) / (1.0f - q)));
}

}  // namespace

AlphaZeroEngine::AlphaZeroEngine(const resnet::Network* net) : net_(net) {
    if (net_) {
        evaluator_ = std::make_unique<resnet::Evaluator>(*net_);
        output_ = std::make_unique<resnet::Output>();
    }
}

// Evalúa la posición con la red y crea los hijos con sus probabilidades a priori (softmax de los
// logits de las jugadas legales). Devuelve el valor para el bando al turno.
float AlphaZeroEngine::expand(Position& pos, int nodeIndex) {
    MoveList moves;
    generateLegal(pos, moves);
    Node& node = nodes_[nodeIndex];

    if (moves.empty()) {
        node.terminal = pos.inCheck() ? 1 : 2;
        return pos.inCheck() ? -1.0f : 0.0f;  // el bando al turno está mate o ahogado
    }
    // En la raíz nunca: la partida sigue aunque la posición ya haya aparecido, y hay que elegir jugada
    if (nodeIndex != 0 && (pos.isRepetition(1) || pos.isFiftyMoveDraw() || pos.hasInsufficientMaterial())) {
        node.terminal = 2;
        return 0.0f;
    }

    evaluator_->evaluate(pos, *output_);
    if (int(nodes_.size() + moves.size()) > kMaxNodes) return output_->value;

    const Color stm = pos.sideToMove();
    float logits[MoveList::kMaxMoves];
    float maxLogit = -1e30f;
    for (std::size_t i = 0; i < moves.size(); ++i) {
        float l = output_->policy[resnet::policyIndex(stm, moves[i])];
        // La política comparte índice para todas las promociones: se penalizan las menores
        if (moves[i].isPromotion() && moves[i].promotionType() != QUEEN) l -= 5.0f;
        logits[i] = l;
        maxLogit = std::max(maxLogit, l);
    }
    float sum = 0.0f;
    for (std::size_t i = 0; i < moves.size(); ++i) sum += logits[i] = std::exp(logits[i] - maxLogit);

    const int first = int(nodes_.size());
    for (std::size_t i = 0; i < moves.size(); ++i) {
        Node child;
        child.move = moves[i].raw();
        child.prior = logits[i] / sum;
        nodes_.push_back(child);
    }
    // nodes_ puede haberse realojado: no usar `node`
    nodes_[nodeIndex].firstChild = first;
    nodes_[nodeIndex].numChildren = uint16_t(moves.size());
    return output_->value;
}

// PUCT: Q + c * P * sqrt(N_padre) / (1 + N). Los hijos sin visitar usan el Q del padre
// menos una reducción ("first play urgency") para no explorarlos todos a ciegas.
int AlphaZeroEngine::selectChild(int nodeIndex) const {
    const Node& node = nodes_[nodeIndex];
    const float sqrtParent = std::sqrt(float(std::max<uint32_t>(node.visits, 1)));
    // node.value es desde quien movió al padre (el rival): para el bando que elige ahora se invierte
    const float parentQ = node.visits ? -node.value / float(node.visits) : 0.0f;
    const float fpu = parentQ - kFpuReduction;

    int best = node.firstChild;
    float bestScore = -1e30f;
    for (int i = node.firstChild; i < node.firstChild + node.numChildren; ++i) {
        const Node& c = nodes_[i];
        if (c.terminal == 1) return i;  // mate inmediato
        const float q = c.visits ? c.value / float(c.visits) : fpu;
        const float u = kCpuct * c.prior * sqrtParent / (1.0f + float(c.visits));
        if (q + u > bestScore) {
            bestScore = q + u;
            best = i;
        }
    }
    return best;
}

int AlphaZeroEngine::bestChild() const {
    const Node& root = nodes_[0];
    int best = root.firstChild;
    for (int i = root.firstChild; i < root.firstChild + root.numChildren; ++i) {
        if (nodes_[i].terminal == 1) return i;
        const Node& c = nodes_[i];
        const Node& b = nodes_[best];
        if (c.visits > b.visits || (c.visits == b.visits && c.prior > b.prior)) best = i;
    }
    return best;
}

void AlphaZeroEngine::report(const InfoCallback& onInfo, uint64_t playouts, int maxDepth) const {
    if (!onInfo || nodes_[0].numChildren == 0) return;
    SearchInfo info;
    info.nodes = playouts;
    info.timeMs = clock_.elapsedMs();
    info.seldepth = maxDepth;
    const int best = bestChild();
    const Node& b = nodes_[best];
    if (b.terminal == 1) info.score = kMateScore - 1;
    else info.score = b.visits ? valueToCentipawns(b.value / float(b.visits)) : 0;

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
    onInfo(info);
}

Move AlphaZeroEngine::search(Position& pos, const SearchLimits& limitsIn, const InfoCallback& onInfo) {
    MoveList rootMoves;
    generateLegal(pos, rootMoves);
    if (rootMoves.empty()) return Move::none();
    if (!net_) return rootMoves[0];

    // Mate en una: se juega directamente aunque la política no lo priorice
    for (Move m : rootMoves) {
        pos.makeMove(m);
        MoveList replies;
        generateLegal(pos, replies);
        const bool mate = replies.empty() && pos.inCheck();
        pos.unmakeMove(m);
        if (mate) {
            if (onInfo) {
                SearchInfo info;
                info.depth = info.seldepth = 1;
                info.score = kMateScore - 1;
                info.pv = {m};
                onInfo(info);
            }
            return m;
        }
    }

    SearchLimits limits = limitsIn;
    if (!limits.movetimeMs && !limits.nodes) limits.movetimeMs = kDefaultMovetimeMs;
    stopRequested_ = false;
    clock_.start(limits);

    nodes_.clear();
    nodes_.reserve(1 << 14);
    nodes_.push_back(Node{});
    const float rootValue = expand(pos, 0);
    nodes_[0].visits = 1;
    nodes_[0].value = -rootValue;  // desde quien movió a la raíz (el rival)

    std::vector<int> path;
    std::vector<Move> moves;
    uint64_t playouts = 0;
    int maxDepth = 0;
    int lastReport = 0;

    while (!clock_.outOfTime() && !clock_.outOfNodes(playouts) && !stopRequested_) {
        if (rootMoves.size() == 1 && playouts >= 1) break;
        ++playouts;
        path.assign(1, 0);
        moves.clear();
        int idx = 0;
        while (nodes_[idx].numChildren > 0 && !nodes_[idx].terminal) {
            idx = selectChild(idx);
            const Move m = Move::fromRaw(nodes_[idx].move);
            pos.makeMove(m);
            moves.push_back(m);
            path.push_back(idx);
        }
        maxDepth = std::max(maxDepth, int(moves.size()));

        // Valor desde el punto de vista de quien movió al nodo hoja
        float value;
        const Node& leaf = nodes_[idx];
        if (leaf.terminal) value = leaf.terminal == 1 ? 1.0f : 0.0f;
        else value = -expand(pos, idx);

        for (int i = int(path.size()) - 1; i >= 0; --i) {
            Node& n = nodes_[path[i]];
            n.visits++;
            n.value += value;
            value = -value;
        }
        for (int i = int(moves.size()) - 1; i >= 0; --i) pos.unmakeMove(moves[i]);

        const int t = clock_.elapsedMs();
        if (t - lastReport >= 250) {
            report(onInfo, playouts, maxDepth);
            lastReport = t;
        }
    }

    report(onInfo, playouts, maxDepth);
    if (nodes_[0].numChildren == 0) return rootMoves[0];  // árbol lleno antes de expandir la raíz
    return Move::fromRaw(nodes_[bestChild()].move);
}

}  // namespace chess
