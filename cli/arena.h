#pragma once

#include <random>
#include <string>
#include <vector>

#include "core/game.h"
#include "core/position.h"
#include "engines/engine.h"

namespace chess {

// Valor de una opción "--nombre valor" de la línea de órdenes, o `def` si no aparece
std::string cliOption(const std::vector<std::string>& args, const std::string& name, const std::string& def);

// Apertura aleatoria de unas pocas jugadas para que las partidas no se repitan
Position randomOpening(std::mt19937_64& rng, int plies);

// Juega una partida completa entre dos motores. Tablas por longitud a partir de `maxPlies`.
GameResult playGame(Engine& white, Engine& black, const Position& start, const SearchLimits& limits,
                    GameEndReason& reason, int maxPlies = 400);

}  // namespace chess
