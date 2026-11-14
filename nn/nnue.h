#pragma once

#include <cstddef>
#include <cstdint>

#include "core/position.h"

// Red NNUE (Efficiently Updatable Neural Network) de tipo "perspectiva":
//
//   768 entradas (pieza x casilla, relativas a cada bando)
//     -> capa de 256 neuronas compartida, una copia por bando (el "acumulador")
//     -> SCReLU sobre [acumulador del bando al turno, acumulador del rival]
//     -> 1 salida (evaluación en centipeones)
//
// El acumulador se actualiza de forma incremental: mover una pieza solo resta una fila de pesos
// y suma otra, en lugar de recalcular la primera capa entera. Pesos cuantizados en int16.
namespace chess::nnue {

constexpr int kInputs = 768;
constexpr int kHidden = 256;
constexpr int QA = 255;    // escala de la capa de entrada
constexpr int QB = 64;     // escala de la capa de salida
constexpr int kScale = 400;

struct Network {
    alignas(64) int16_t ftWeights[kInputs * kHidden];
    alignas(64) int16_t ftBiases[kHidden];
    alignas(64) int16_t outWeights[2 * kHidden];
    int32_t outBias;
};

struct Accumulator {
    alignas(64) int16_t values[2][kHidden];  // [perspectiva][neurona]
};

// Carga una red desde el formato binario exportado por training/nnue_train.py
bool load(Network& net, const uint8_t* data, std::size_t size);

// Red embebida en el ejecutable (nets/default.nnue). nullptr si no es válida.
const Network* defaultNetwork();

// Índice de la entrada para una pieza en una casilla, vista desde `perspective`
inline int featureIndex(Color perspective, Piece piece, int sq) {
    if (perspective == WHITE) return int(piece) * 64 + sq;
    const int flipped = (int(piece) + 6) % 12;  // los colores se intercambian
    return flipped * 64 + (sq ^ 56);            // y el tablero se refleja
}

void refresh(const Network& net, const Position& pos, Accumulator& acc);
void addPiece(const Network& net, Accumulator& acc, Piece piece, int sq);
void removePiece(const Network& net, Accumulator& acc, Piece piece, int sq);
void movePiece(const Network& net, Accumulator& acc, Piece piece, int from, int to);

// Evaluación en centipeones desde el punto de vista de `stm`
int evaluate(const Network& net, const Accumulator& acc, Color stm);

}  // namespace chess::nnue
