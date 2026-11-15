#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

#include "core/position.h"

// Red residual convolucional de política y valor, al estilo AlphaZero (a pequeña escala):
//
//   17 planos de 8x8 (piezas propias y rivales, enroques, al paso), siempre desde el bando al turno
//     -> convolución 3x3 de entrada + B bloques residuales (2 convoluciones 3x3 cada uno)
//     -> cabeza de política: 1x1 -> 1x1 con 64 canales = logits[origen][destino] (4096 jugadas)
//     -> cabeza de valor: 1x1 -> capa densa -> tanh (resultado esperado en [-1, 1])
//
// La normalización por lotes se fusiona con las convoluciones al exportar, así que aquí solo hay
// convoluciones con sesgo, ReLU y sumas residuales. Pesos guardados en float16.
namespace chess::resnet {

constexpr int kInputPlanes = 17;
constexpr int kPolicySize = 64 * 64;

struct Conv {
    int in = 0, out = 0, k = 0;
    std::vector<float> weights;  // [out][in][k][k]
    std::vector<float> bias;     // [out]
};

struct Dense {
    int in = 0, out = 0;
    std::vector<float> weights;  // [out][in]
    std::vector<float> bias;
};

struct Network {
    int filters = 0;
    int blocks = 0;
    Conv input;
    std::vector<Conv> body;  // 2 por bloque
    Conv policyHidden, policyOut;
    Conv valueConv;
    Dense valueHidden, valueOut;
};

struct Output {
    float policy[kPolicySize];  // logits sin normalizar, en coordenadas del bando al turno
    float value;                // [-1, 1] desde el bando al turno
};

bool load(Network& net, const uint8_t* data, std::size_t size);
const Network* defaultNetwork();

// Índice de política de una jugada (las coordenadas se reflejan si juegan las negras)
inline int policyIndex(Color stm, Move m) {
    const int flip = stm == WHITE ? 0 : 56;
    return (m.from() ^ flip) * 64 + (m.to() ^ flip);
}

class Evaluator {
public:
    explicit Evaluator(const Network& net);
    void evaluate(const Position& pos, Output& out);

private:
    const Network& net_;
    // Planos con un borde de ceros: 10x10 por canal, para convoluciones 3x3 sin comprobaciones
    std::vector<float> a_, b_, c_, input_;
};

}  // namespace chess::resnet
