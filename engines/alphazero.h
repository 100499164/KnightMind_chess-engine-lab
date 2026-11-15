#pragma once

#include <memory>
#include <vector>

#include "engines/engine.h"
#include "nn/resnet.h"

namespace chess {

// MCTS al estilo AlphaZero (PUCT): la red de política decide qué jugadas explorar primero y la
// de valor sustituye a las simulaciones aleatorias. Evalúa muy pocas posiciones (cientos o miles)
// comparado con alfa-beta (millones), pero cada evaluación "entiende" mucho más.
class AlphaZeroEngine final : public Engine {
public:
    explicit AlphaZeroEngine(const resnet::Network* net = resnet::defaultNetwork());

    std::string id() const override { return "alphazero"; }
    std::string name() const override { return "AlphaZero-lite"; }
    std::string description() const override {
        return "MCTS guiado por una red residual convolucional de política y valor (al estilo "
               "AlphaZero), entrenada en PyTorch e inferida en C++.";
    }

    bool ready() const { return net_ != nullptr; }
    Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) override;

private:
    struct Node {
        int32_t firstChild = -1;
        uint16_t numChildren = 0;
        uint16_t move = 0;
        float prior = 0.0f;
        uint32_t visits = 0;
        float value = 0.0f;    // suma de valores desde el punto de vista de quien movió aquí
        uint8_t terminal = 0;  // 0 no, 1 gana quien movió, 2 tablas
    };

    static constexpr int kMaxNodes = 1'000'000;
    static constexpr float kCpuct = 2.0f;
    static constexpr float kFpuReduction = 0.25f;

    float expand(Position& pos, int nodeIndex);  // devuelve el valor desde el bando al turno
    int selectChild(int nodeIndex) const;
    int bestChild() const;
    void report(const InfoCallback& onInfo, uint64_t playouts, int maxDepth) const;

    const resnet::Network* net_;
    std::unique_ptr<resnet::Evaluator> evaluator_;
    std::unique_ptr<resnet::Output> output_;
    std::vector<Node> nodes_;
    SearchClock clock_;
};

}  // namespace chess
