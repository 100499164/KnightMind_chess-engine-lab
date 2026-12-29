#pragma once

#include <array>
#include <string>

#include "engines/alphabeta.h"

namespace chess {

namespace evolved {

// Pesos de la evaluación que evoluciona el algoritmo genético (`chess_cli evolve`).
// Pares mg/eg: medio juego y final, interpolados según el material que queda.
enum Param : int {
    PAWN_MG, PAWN_EG, KNIGHT_MG, KNIGHT_EG, BISHOP_MG, BISHOP_EG, ROOK_MG, ROOK_EG, QUEEN_MG, QUEEN_EG,
    PST_PAWN_MG, PST_PAWN_EG, PST_KNIGHT_MG, PST_KNIGHT_EG, PST_BISHOP_MG, PST_BISHOP_EG,
    PST_ROOK_MG, PST_ROOK_EG, PST_QUEEN_MG, PST_QUEEN_EG, PST_KING_MG, PST_KING_EG,
    BISHOP_PAIR_MG, BISHOP_PAIR_EG, DOUBLED_MG, DOUBLED_EG, ISOLATED_MG, ISOLATED_EG,
    PASSED_MG, PASSED_EG, ROOK_OPEN_MG, ROOK_OPEN_EG, ROOK_SEMI_MG, ROOK_SEMI_EG,
    MOB_KNIGHT_MG, MOB_KNIGHT_EG, MOB_BISHOP_MG, MOB_BISHOP_EG, MOB_ROOK_MG, MOB_ROOK_EG,
    MOB_QUEEN_MG, MOB_QUEEN_EG, KING_SHIELD, KING_ATTACK, TEMPO,
    kNumParams
};

struct ParamInfo {
    const char* name;
    int lo, hi;  // rango de búsqueda del algoritmo genético
};

extern const ParamInfo kParams[kNumParams];

using Genome = std::array<int, kNumParams>;

// Desglose de la evaluación por términos, para explicarla: lo que suma cada término a cada bando en
// medio juego y en final, y la fase (0 = final puro, 24 = todas las piezas) con la que se interpolan.
enum Term : int { T_MATERIAL, T_PST, T_PAWNS, T_ROOKS, T_MOBILITY, T_BISHOP_PAIR, T_KING, T_TEMPO, kNumTerms };
constexpr int kMaxPhase = 24;
struct Terms {
    int mg[2][kNumTerms] = {};
    int eg[2][kNumTerms] = {};
    int phase = 0;
};
void evaluateTerms(const Position& pos, const Genome& g, Terms& out);

// Evaluación desde el punto de vista del bando al turno
int evaluate(const Position& pos, const Genome& g);

// Genoma de texto: una línea "nombre valor" por parámetro
std::string serialize(const Genome& g);
bool parse(const std::string& text, Genome& g);

// El mejor genoma encontrado, embebido desde nets/evolved.txt
const Genome& defaultGenome();

}  // namespace evolved

// "Evolutivo": la misma búsqueda alfa-beta, con una evaluación cuyos pesos no ha escrito nadie:
// los ha encontrado un algoritmo genético haciendo jugar entre sí a generaciones de motores.
class EvolvedEngine final : public AlphaBetaEngine {
public:
    explicit EvolvedEngine(const evolved::Genome& genome = evolved::defaultGenome()) : genome_(genome) {}

    void setGenome(const evolved::Genome& g) { genome_ = g; }

    std::string id() const override { return "evolved"; }
    std::string name() const override { return "Evolutivo"; }
    std::string description() const override {
        return "Alfa-beta con una evaluación de 45 pesos descubiertos por un algoritmo genético a partir "
               "de valores aleatorios, sin conocimiento humano de partida.";
    }

protected:
    int evaluate(const Position& pos) override { return evolved::evaluate(pos, genome_); }

private:
    evolved::Genome genome_;
};

}  // namespace chess
