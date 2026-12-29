#pragma once

#include <string>
#include <vector>

namespace chess {

// `chess_cli puzzles`: saca problemas tácticos de partidas entre los motores. NNUE recorre cada partida
// buscando la jugada con la que un bando pasa de una posición igualada a una ganadora porque el rival
// acaba de fallar; la solución se comprueba jugada a jugada (cada jugada del que resuelve debe ser la
// única buena) y termina en mate o cuando se ha ganado material de verdad.
int cmdPuzzles(const std::vector<std::string>& args);

}  // namespace chess
