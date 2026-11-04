#pragma once

#include "engines/engine.h"

namespace chess {

class RandomEngine final : public Engine {
public:
    std::string id() const override { return "random"; }
    std::string name() const override { return "Aleatorio"; }
    std::string description() const override {
        return "Elige una jugada legal al azar. El rival perfecto para tu primera victoria.";
    }
    Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) override;
};

class GreedyEngine final : public Engine {
public:
    std::string id() const override { return "greedy"; }
    std::string name() const override { return "Greedy"; }
    std::string description() const override {
        return "Mira una sola jugada: da mate si puede y si no captura la pieza más valiosa, "
               "sin pensar en la respuesta del rival.";
    }
    Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) override;
};

class MinimaxEngine final : public Engine {
public:
    static constexpr int kDefaultDepth = 3;

    std::string id() const override { return "minimax"; }
    std::string name() const override { return "Minimax"; }
    std::string description() const override {
        return "Minimax puro sin podas: explora todas las variantes hasta una profundidad fija "
               "con una evaluación clásica. Sufre el efecto horizonte.";
    }
    Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) override;

private:
    int negamax(Position& pos, int depth, int ply);

    SearchClock clock_;
    uint64_t nodes_ = 0;
    bool aborted_ = false;
    Move rootBest_;
};

}  // namespace chess
