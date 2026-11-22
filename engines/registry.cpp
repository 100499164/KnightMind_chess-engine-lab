#include "engines/alphabeta.h"
#include "engines/alphazero.h"
#include "engines/evolved.h"
#include "engines/mcts.h"
#include "engines/nnue_engine.h"
#include "engines/pns.h"
#include "engines/policy_engine.h"
#include "engines/simple_engines.h"

namespace chess {

namespace {

using Factory = std::unique_ptr<Engine> (*)();

template <typename T>
std::unique_ptr<Engine> make() {
    return std::make_unique<T>();
}

// Ordenados de más débil a más fuerte
constexpr Factory kFactories[] = {
    make<RandomEngine>,
    make<GreedyEngine>,
    make<PolicyEngine>,
    make<MinimaxEngine>,
    make<MctsEngine>,
    make<AlphaZeroEngine>,
    make<PnsEngine>,
    make<EvolvedEngine>,
    make<AlphaBetaEngine>,
    make<NnueEngine>,
};

}  // namespace

std::vector<EngineDescriptor> availableEngines() {
    std::vector<EngineDescriptor> out;
    for (Factory f : kFactories) {
        auto e = f();
        out.push_back({e->id(), e->name(), e->description()});
    }
    return out;
}

std::unique_ptr<Engine> createEngine(const std::string& id) {
    for (Factory f : kFactories) {
        auto e = f();
        if (e->id() == id) return e;
    }
    return nullptr;
}

}  // namespace chess
