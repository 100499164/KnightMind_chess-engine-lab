#include "engines/policy_engine.h"

#include <algorithm>
#include <chrono>
#include <cmath>

#include "core/movegen.h"

namespace chess {

PolicyEngine::PolicyEngine(const resnet::Network* net) : net_(net) {
    if (net_) {
        evaluator_ = std::make_unique<resnet::Evaluator>(*net_);
        output_ = std::make_unique<resnet::Output>();
    }
}

Move PolicyEngine::search(Position& pos, const SearchLimits&, const InfoCallback& onInfo) {
    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) return Move::none();
    if (!net_) return moves[0];

    const auto start = std::chrono::steady_clock::now();
    evaluator_->evaluate(pos, *output_);
    const Color stm = pos.sideToMove();

    Move best = moves[0];
    float bestLogit = -1e30f;
    for (Move m : moves) {
        float l = output_->policy[resnet::policyIndex(stm, m)];
        // Todas las promociones comparten índice de política: se prefiere la de dama
        if (m.isPromotion() && m.promotionType() != QUEEN) l -= 5.0f;
        if (l > bestLogit) {
            bestLogit = l;
            best = m;
        }
    }

    if (onInfo) {
        SearchInfo info;
        info.depth = 1;
        info.seldepth = 1;
        const float q = std::clamp(output_->value, -0.995f, 0.995f);
        info.score = int(400.0f * std::log((1.0f + q) / (1.0f - q)));
        info.nodes = 1;
        info.timeMs = int(std::chrono::duration_cast<std::chrono::milliseconds>(
                              std::chrono::steady_clock::now() - start).count());
        info.pv = {best};
        onInfo(info);
    }
    return best;
}

}  // namespace chess
