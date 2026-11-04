// Motores sencillos: aleatorio, greedy y minimax puro.
#include <random>

#include "core/movegen.h"
#include "engines/eval_classic.h"
#include "engines/simple_engines.h"

namespace chess {

namespace {

std::mt19937_64& rng() {
    static std::mt19937_64 gen{std::random_device{}()};
    return gen;
}

}  // namespace

// ---------------------------------------------------------------- Aleatorio
Move RandomEngine::search(Position& pos, const SearchLimits&, const InfoCallback& onInfo) {
    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) return Move::none();
    const Move best = moves[std::uniform_int_distribution<std::size_t>(0, moves.size() - 1)(rng())];
    if (onInfo) {
        SearchInfo info;
        info.depth = 0;
        info.nodes = moves.size();
        info.pv = {best};
        onInfo(info);
    }
    return best;
}

// ---------------------------------------------------------------- Greedy
// Mira una sola jugada: busca el mate inmediato y, si no, la que deja más material propio
// frente al rival. No ve las recapturas: "se come todo lo que ve".
Move GreedyEngine::search(Position& pos, const SearchLimits&, const InfoCallback& onInfo) {
    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) return Move::none();

    const Color us = pos.sideToMove();
    Move best = moves[0];
    int bestScore = -kInfinity;
    std::uniform_int_distribution<int> noise(0, 9);

    for (Move m : moves) {
        pos.makeMove(m);
        int score;
        MoveList replies;
        generateLegal(pos, replies);
        if (replies.empty() && pos.inCheck()) score = kMateScore;
        else if (replies.empty()) score = 0;  // ahogado: lo evita si va ganando
        else score = eval::material(pos, us) - eval::material(pos, ~us) + noise(rng());
        pos.unmakeMove(m);

        if (score > bestScore) {
            bestScore = score;
            best = m;
        }
    }

    if (onInfo) {
        SearchInfo info;
        info.depth = 1;
        info.score = bestScore;
        info.nodes = moves.size();
        info.pv = {best};
        onInfo(info);
    }
    return best;
}

// ---------------------------------------------------------------- Minimax
// Negamax sin ninguna poda: explora el árbol completo hasta la profundidad dada.
// Útil como referencia didáctica (el número de nodos crece como b^d).
int MinimaxEngine::negamax(Position& pos, int depth, int ply) {
    if ((++nodes_ & 1023) == 0 && (clock_.outOfTime() || clock_.outOfNodes(nodes_) || stopRequested_))
        aborted_ = true;
    if (aborted_) return 0;

    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) return pos.inCheck() ? -kMateScore + ply : 0;
    if (ply > 0 && (pos.isFiftyMoveDraw() || pos.isRepetition(1) || pos.hasInsufficientMaterial()))
        return 0;
    if (depth == 0) return eval::evaluate(pos);

    int best = -kInfinity;
    for (Move m : moves) {
        pos.makeMove(m);
        const int score = -negamax(pos, depth - 1, ply + 1);
        pos.unmakeMove(m);
        if (aborted_) return 0;
        if (score > best) {
            best = score;
            if (ply == 0) rootBest_ = m;
        }
    }
    return best;
}

Move MinimaxEngine::search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) {
    stopRequested_ = false;
    clock_.start(limits);
    nodes_ = 0;

    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) return Move::none();
    Move best = moves[0];

    const int maxDepth = limits.depth > 0 ? limits.depth : kDefaultDepth;
    for (int depth = 1; depth <= maxDepth; ++depth) {
        aborted_ = false;
        rootBest_ = Move::none();
        const int score = negamax(pos, depth, 0);
        if (aborted_) break;
        best = rootBest_;
        if (onInfo) {
            SearchInfo info;
            info.depth = info.seldepth = depth;
            info.score = score;
            info.nodes = nodes_;
            info.timeMs = clock_.elapsedMs();
            info.pv = {best};
            onInfo(info);
        }
        if (isMateScore(score)) break;
    }
    return best;
}

}  // namespace chess
