#pragma once

#include <string>
#include <vector>

namespace chess {

// `chess_cli calibrate`: relaciona la precisión que calcula el análisis de partidas de la web con el Elo
// del torneo. Cada motor juega partidas contra sí mismo, NNUE analiza cada jugada con las mismas fórmulas
// que la web (probabilidad de victoria y precisión exponencial) y se ajusta una recta Elo ≈ a + b·precisión
// (medida en posiciones disputadas, entre el 20 y el 80 % de probabilidad de ganar).
int cmdCalibrate(const std::vector<std::string>& args);

}  // namespace chess
