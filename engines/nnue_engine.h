#pragma once

#include <vector>

#include "engines/alphabeta.h"
#include "nn/nnue.h"

namespace chess {

// La misma búsqueda alfa-beta, pero evaluando con una red neuronal NNUE entrenada con
// partidas del propio motor clásico. El acumulador se mantiene en una pila sincronizada
// con make/unmake mediante los ganchos de AlphaBetaEngine.
class NnueEngine : public AlphaBetaEngine {
public:
    explicit NnueEngine(const nnue::Network* net = nnue::defaultNetwork());

    std::string id() const override { return "nnue"; }
    std::string name() const override { return "NNUE"; }
    std::string description() const override {
        return "Búsqueda alfa-beta con una red neuronal NNUE (768→2×256→1) entrenada en PyTorch "
               "con millones de posiciones de autojuego e inferida en C++ con int16.";
    }

    bool ready() const { return net_ != nullptr; }

protected:
    int evaluate(const Position& pos) override;
    void onSearchStart(const Position& pos) override;
    void onMake(const Position& pos, Move m) override;
    void onUnmake() override;

private:
    const nnue::Network* net_;
    std::vector<nnue::Accumulator> stack_;
    int top_ = 0;
};

}  // namespace chess
