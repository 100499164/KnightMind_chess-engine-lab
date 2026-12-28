#pragma once

#include <string>
#include <vector>

#include "core/position.h"
#include "engines/engine.h"

// Análisis de partidas: lo que necesita la revisión de una partida además de la evaluación. La mejor y la
// segunda mejor jugada de cada posición (para saber si una jugada era la única buena) y hechos objetivos
// de cada jugada (qué captura, qué deja colgando, si da una horquilla, si sacrifica material...), que la
// web convierte en frases. Todo en JSON para cruzar la frontera de WebAssembly.
namespace chess::analysis {

// Valor de cada tipo de pieza en centipeones para los cálculos de material (el rey no se cambia)
constexpr int kValue[7] = {100, 300, 320, 500, 900, 0, 0};

// Intercambio estático: material que gana (o pierde, si es negativo) quien juega `m` si a partir de ahí
// ambos bandos capturan en la casilla de destino mientras les convenga, siempre con la pieza menos valiosa.
int see(const Position& pos, Move m);

// Lo más que puede ganar el bando al turno capturando la pieza de `sq` (0 si no gana nada).
int threatOn(Position& pos, int sq);

struct Line {
    Move move;
    int score = 0;  // centipeones desde el bando al turno
    std::vector<Move> pv;
};

// Mejor y segunda mejor jugada con el motor dado (debe ser de la familia alfa-beta para respetar las
// jugadas excluidas). `secondMs` = 0 no busca la segunda. Devuelve false si no hay jugadas legales.
bool bestTwo(Engine& engine, Position& pos, int firstMs, int secondMs, Line& best, Line& second, bool& hasSecond);

// JSON: {"legal":n,"best":{...},"second":{...}|null}; cada línea con uci, san, score, mate, pv y pvSan.
std::string analyzePosition(Engine& engine, Position& pos, int firstMs, int secondMs);

// JSON con los hechos de jugar `played` en `pos`. `bestPv` es la variante principal desde `pos` y
// `replyPv` la mejor continuación tras `played` (las dos opcionales; sirven para medir el material que
// gana cada línea). `pos` queda como estaba.
std::string moveFacts(Position& pos, Move played, const std::vector<Move>& bestPv, const std::vector<Move>& replyPv);

// Convierte una lista UCI separada por espacios en jugadas legales a partir de `pos` (se detiene en la
// primera ilegal).
std::vector<Move> parseLine(const Position& pos, const std::string& ucis);

}  // namespace chess::analysis
