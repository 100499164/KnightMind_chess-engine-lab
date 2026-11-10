#pragma once

#include <random>
#include <vector>

#include "engines/engine.h"

namespace chess {

// Monte Carlo Tree Search (UCT). En vez de explorar todas las variantes, construye un árbol
// asimétrico: selecciona con UCB1, expande, simula una partida corta semialeatoria y
// propaga el resultado. Juega con un estilo muy distinto al de la búsqueda alfa-beta.
class MctsEngine final : public Engine {
public:
    std::string id() const override { return "mcts"; }
    std::string name() const override { return "MCTS"; }
    std::string description() const override {
        return "Monte Carlo Tree Search: miles de partidas simuladas cortas y semialeatorias "
               "guían un árbol que se expande solo por las jugadas prometedoras (UCT).";
    }

    Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) override;

private:
    struct Node {
        int32_t firstChild = -1;   // índice del primer hijo en nodes_ (hijos contiguos)
        uint16_t numChildren = 0;
        uint16_t move = 0;
        uint32_t visits = 0;
        float value = 0.0f;        // suma de resultados desde el punto de vista de quien movió aquí
        uint8_t terminal = 0;      // 0 = no, 1 = victoria de quien movió, 2 = tablas
    };

    static constexpr int kMaxNodes = 2'000'000;
    static constexpr int kRolloutPlies = 2;
    static constexpr float kExploration = 1.0f;

    int selectChild(const Node& node) const;
    bool expand(Position& pos, int nodeIndex);
    float rollout(Position& pos);
    float evaluateTerminal(const Position& pos, uint8_t& terminal) const;
    void report(const Position& pos, const InfoCallback& onInfo, uint64_t iterations, int maxDepth) const;
    int bestChild() const;

    std::vector<Node> nodes_;
    SearchClock clock_;
    std::mt19937_64 rng_{0xC0FFEE};
};

}  // namespace chess
