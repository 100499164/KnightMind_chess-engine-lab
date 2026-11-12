#pragma once

#include <cstdint>
#include <string>

namespace chess {

// Registro binario de 68 bytes por posición (lo lee training/nnue_train.py)
#pragma pack(push, 1)
struct PackedPosition {
    uint8_t squares[32];  // casilla de cada pieza (a1 = 0)
    uint8_t pieces[32];   // pieza 0..11 (P N B R Q K blancas, luego negras); 12 = hueco
    int16_t score;        // puntuación de la búsqueda, desde las blancas (centipeones)
    int8_t result;        // resultado de la partida, desde las blancas: 1, 0, -1
    uint8_t stm;          // bando al turno: 0 blancas, 1 negras
};
// Registro de 72 bytes para la red de política y valor (training/az_train.py): todas las
// posiciones, con la jugada elegida por el motor y los derechos de enroque / al paso.
struct PolicyPosition {
    uint8_t squares[32];
    uint8_t pieces[32];
    int16_t score;        // desde las blancas
    int8_t result;        // desde las blancas
    uint8_t stm;
    uint16_t move;        // origen | destino << 6 | pieza de promoción (0 ninguna, 1 N .. 4 Q) << 12
    uint8_t castling;     // bits: K Q k q
    uint8_t enPassant;    // casilla o 64 si no hay
};
#pragma pack(pop)
static_assert(sizeof(PackedPosition) == 68);
static_assert(sizeof(PolicyPosition) == 72);

struct DatagenOptions {
    std::string outPath = "training/data/positions.bin";
    int games = 1000;
    int threads = 4;
    uint64_t nodes = 6000;  // nodos por jugada
    uint64_t seed = 1;
    bool policy = false;    // formato PolicyPosition en vez de PackedPosition
    std::string engine = "alphabeta";  // motor que juega las partidas
};

int runDatagen(const DatagenOptions& opt);

}  // namespace chess
