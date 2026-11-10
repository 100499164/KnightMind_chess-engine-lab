// Tests de motores: todos devuelven jugadas legales y los de búsqueda encuentran mates conocidos.
#include <cstdlib>
#include <iostream>
#include <string>

#include "core/movegen.h"
#include "engines/engine.h"

using namespace chess;

namespace {

int failures = 0;

void check(bool cond, const std::string& what) {
    if (!cond) {
        std::cerr << "FALLO: " << what << "\n";
        ++failures;
    }
}

bool isLegal(const Position& pos, Move m) {
    MoveList moves;
    generateLegal(pos, moves);
    for (Move l : moves)
        if (l == m) return true;
    return false;
}

void testLegalMoves() {
    const char* fens[] = {
        kStartFen.c_str(),
        "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
        "8/8/8/8/5k2/8/6q1/7K w - - 0 1",  // única jugada legal: Kxg2
    };
    for (const auto& e : availableEngines()) {
        auto engine = createEngine(e.id);
        for (const char* fen : fens) {
            Position pos(fen);
            const std::string before = pos.fen();
            SearchLimits limits;
            limits.movetimeMs = 100;
            const Move m = engine->search(pos, limits, nullptr);
            check(isLegal(pos, m), e.id + " devuelve jugada ilegal en " + fen);
            check(pos.fen() == before, e.id + " no restaura la posición");
        }
    }
}

void testMates() {
    struct MateCase {
        const char* engine;
        const char* fen;
        const char* best;
    };
    const MateCase cases[] = {
        {"greedy", "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8"},
        {"minimax", "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8"},
        {"mcts", "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8"},
        {"mcts", "1k6/ppp5/8/8/8/8/5PPP/3R2K1 w - - 0 1", "d1d8"},
        {"alphabeta", "r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1", "d5f6"},
        {"alphabeta", "1k6/ppp5/8/8/8/8/5PPP/3R2K1 w - - 0 1", "d1d8"},
    };
    for (const auto& c : cases) {
        auto engine = createEngine(c.engine);
        Position pos(c.fen);
        SearchLimits limits;
        limits.movetimeMs = 1000;
        const Move m = engine->search(pos, limits, nullptr);
        check(m.toUci() == c.best, std::string(c.engine) + " no encuentra " + c.best + " (juega " + m.toUci() + ")");
    }
}

}  // namespace

int main() {
    initTables();
    std::cout << "Tests de motores\n";
    testLegalMoves();
    testMates();
    if (failures) {
        std::cerr << failures << " fallo(s)\n";
        return EXIT_FAILURE;
    }
    std::cout << "Todos los tests pasan\n";
    return EXIT_SUCCESS;
}
