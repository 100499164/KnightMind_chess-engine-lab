#pragma once

#include <string>
#include <vector>

namespace chess {

// Torneo todos contra todos con Elo estimado por máxima verosimilitud (anclado: aleatorio = 0)
int cmdTournament(const std::vector<std::string>& args);

}  // namespace chess
