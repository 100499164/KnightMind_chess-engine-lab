#pragma once

#include "core/position.h"

namespace chess::eval {

// Valores de material de referencia (centipeones, medio juego) para ordenar jugadas
constexpr int kPieceValue[7] = {100, 320, 330, 500, 950, 0, 0};

// Material de la evaluación clásica, escrito a mano: medio juego y final (P, N, B, R, Q, K)
constexpr int kMaterialMg[6] = {85, 320, 335, 480, 960, 0};
constexpr int kMaterialEg[6] = {105, 290, 305, 520, 930, 0};

// Evaluación clásica "tapered": material + tablas pieza-casilla interpoladas entre
// medio juego y final según el material restante, más algunos términos posicionales.
// Devuelve la puntuación desde el punto de vista del bando al turno.
int evaluate(const Position& pos);

// Forma de las tablas pieza-casilla, sin material. `index` en orientación de tabla (fila 8 primero):
// para una pieza blanca en sq se usa sq ^ 56; para una negra, sq. La usa el motor evolutivo.
int pstShape(PieceType pt, int index, bool endgame);

// Solo material (lo usa el motor greedy)
int material(const Position& pos, Color c);

}  // namespace chess::eval
