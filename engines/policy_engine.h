#pragma once

#include <memory>

#include "engines/engine.h"
#include "nn/resnet.h"

namespace chess {

// "Intuición": la red de AlphaZero-lite sin ninguna búsqueda. Evalúa la posición una sola vez y
// juega la jugada a la que su política da más probabilidad. Enseña cuánto "sabe" la red por sí
// sola, como un jugador que mueve a primera vista sin calcular.
class PolicyEngine final : public Engine {
public:
    explicit PolicyEngine(const resnet::Network* net = resnet::defaultNetwork());

    std::string id() const override { return "policy"; }
    std::string name() const override { return "Intuición"; }
    std::string description() const override {
        return "La red de política de AlphaZero-lite sin búsqueda: una sola evaluación por jugada, "
               "juega la jugada que la red considera más probable.";
    }

    Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) override;

private:
    const resnet::Network* net_;
    std::unique_ptr<resnet::Evaluator> evaluator_;
    std::unique_ptr<resnet::Output> output_;
};

}  // namespace chess
