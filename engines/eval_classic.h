#pragma once

#include "core/position.h"

namespace chess::eval {

// Valores de material de referencia (centipeones, medio juego) para ordenar jugadas
constexpr int kPieceValue[7] = {100, 320, 330, 500, 950, 0, 0};

// Evaluación clásica "tapered": material + tablas pieza-casilla interpoladas entre
// medio juego y final según el material restante, más algunos términos posicionales.
// Devuelve la puntuación desde el punto de vista del bando al turno.
int evaluate(const Position& pos);

// Solo material (lo usa el motor greedy)
int material(const Position& pos, Color c);

}  // namespace chess::eval
