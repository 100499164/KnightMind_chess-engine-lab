#pragma once

#include "move.h"

namespace chess {

class Position;

enum class GenType {
    ALL,       // todos los movimientos legales
    NOISY,     // capturas y promociones (para la búsqueda de quiescencia)
};

void generateLegal(const Position& pos, MoveList& list, GenType type = GenType::ALL);

uint64_t perft(Position& pos, int depth);

}  // namespace chess
