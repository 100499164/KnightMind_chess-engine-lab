// Tests del núcleo: perft sobre posiciones de referencia y reglas especiales.
#include <cstdlib>
#include <iostream>
#include <string>

#include "core/movegen.h"
#include "core/position.h"

using namespace chess;

namespace {

int failures = 0;

void check(bool cond, const std::string& what) {
    if (!cond) {
        std::cerr << "FALLO: " << what << "\n";
        ++failures;
    }
}

struct PerftCase {
    const char* name;
    const char* fen;
    int depth;
    uint64_t nodes;
};

// Valores de referencia de https://www.chessprogramming.org/Perft_Results
const PerftCase kPerftCases[] = {
    {"startpos", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", 5, 4865609},
    {"kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 4, 4085603},
    {"pos3", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 6, 11030083},
    {"pos4", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 5, 15833292},
    {"pos5", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 4, 2103487},
    {"pos6", "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", 4, 3894594},
};

// Chess960 (X-FEN/Shredder-FEN). Valores de la tabla de Reinhard Scharnagl, comprobados además
// contra una implementación independiente (python-chess).
const PerftCase kPerft960Cases[] = {
    {"960-1", "bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9", 5, 8146062},
    {"960-2", "2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w HEhe - 1 9", 4, 667366},
    {"960-3", "b1q1rrkb/pppppppp/3nn3/8/P7/1PPP4/4PPPP/BQNNRKRB w GE - 1 9", 4, 273318},
    {"960-4", "qbbnnrkr/2pp2pp/p7/1p2pp2/8/P3PP2/1PPP1KPP/QBBNNR1R w hf - 0 9", 4, 382958},
    {"960-5", "1nbbnrkr/p1p1ppp1/3p4/1p3P1p/3Pq2P/8/PPP1P1P1/QNBBNRKR w HFhf - 0 9", 4, 1171749},
};

void testPerft() {
    for (const auto& c : kPerft960Cases) {
        Position pos(c.fen);
        check(pos.chess960(), std::string("no detecta Chess960 en ") + c.name);
        const std::string before = pos.fen();
        const uint64_t hash = pos.hash();
        const uint64_t n = perft(pos, c.depth);
        check(n == c.nodes, std::string("perft ") + c.name + ": " + std::to_string(n) + " != " + std::to_string(c.nodes));
        check(pos.fen() == before && pos.hash() == hash, std::string("make/unmake no restaura ") + c.name);
        check(Position(before).hash() == hash, std::string("la X-FEN de salida no reproduce ") + c.name);
        std::cout << "  perft " << c.name << " d" << c.depth << " = " << n << "\n";
    }
    for (const auto& c : kPerftCases) {
        Position pos(c.fen);
        const std::string before = pos.fen();
        const uint64_t before_hash = pos.hash();
        const uint64_t n = perft(pos, c.depth);
        check(n == c.nodes, std::string("perft ") + c.name + ": " + std::to_string(n) +
                                " != " + std::to_string(c.nodes));
        check(pos.fen() == before && pos.hash() == before_hash,
              std::string("make/unmake no restaura la posición en ") + c.name);
        std::cout << "  perft " << c.name << " d" << c.depth << " = " << n << "\n";
    }
}

// El hash incremental debe coincidir con el calculado desde cero (vía FEN)
uint64_t hashCheckRecursive(Position& pos, int depth) {
    if (depth == 0) return 0;
    uint64_t errors = 0;
    MoveList moves;
    generateLegal(pos, moves);
    for (Move m : moves) {
        pos.makeMove(m);
        if (Position(pos.fen()).hash() != pos.hash()) ++errors;
        errors += hashCheckRecursive(pos, depth - 1);
        pos.unmakeMove(m);
    }
    return errors;
}

void testZobrist() {
    Position pos(kPerftCases[1].fen);
    check(hashCheckRecursive(pos, 3) == 0, "hash Zobrist incremental incoherente");
}

void testFenRoundTrip() {
    for (const auto& c : kPerftCases) check(Position(c.fen).fen() == c.fen, std::string("FEN ida y vuelta: ") + c.fen);
    Position pos;
    check(!pos.setFen("8/8/8/8/8/8/8/8 w - - 0 1"), "FEN sin reyes debe rechazarse");
    check(!pos.setFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1"), "FEN con 7 filas debe rechazarse");
}

void testGameEnd() {
    Position mate("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3");
    MoveList moves;
    generateLegal(mate, moves);
    check(mate.inCheck() && moves.empty(), "mate del loco");

    Position stalemate("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    generateLegal(stalemate, moves);
    check(!stalemate.inCheck() && moves.empty(), "rey ahogado");

    check(Position("8/8/4k3/8/8/3BK3/8/8 w - - 0 1").hasInsufficientMaterial(), "K+B vs K es tablas");
    check(!Position("8/8/4k3/8/8/3RK3/8/8 w - - 0 1").hasInsufficientMaterial(), "K+R vs K no es tablas");

    Position rep;
    for (int i = 0; i < 2; ++i)
        for (const char* uci : {"g1f3", "g8f6", "f3g1", "f6g8"}) rep.makeMove(rep.parseUci(uci));
    check(rep.isRepetition(2), "triple repetición");
}

void testSan() {
    Position pos("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
    check(pos.toSan(pos.parseUci("e1g1")) == "O-O", "SAN enroque corto");
    check(pos.toSan(pos.parseUci("e5f7")) == "Nxf7", "SAN captura de caballo");
    check(pos.toSan(pos.parseUci("c3b1")) == "Nb1", "SAN caballo");
    check(pos.toSan(pos.parseUci("d5e6")) == "dxe6", "SAN captura de peón");
    Position promo("8/P6k/8/8/8/8/8/K7 w - - 0 1");
    check(promo.toSan(promo.parseUci("a7a8q")) == "a8=Q", "SAN promoción");
}

// Enroques de Chess960 en los que las casillas de rey y torre se cruzan o el rey no se mueve
void testChess960() {
    check(Position(chess960Fen(518)).fen() == kStartFen, "Chess960 nº 518 = posición normal");
    check(chess960Fen(0).rfind("bbqnnrkr/", 0) == 0, "Chess960 nº 0 = BBQNNRKR");
    check(!Position(kStartFen).chess960(), "la posición normal no es Chess960");

    // Rey b1 y torre a1: O-O-O deja el rey en c1 y la torre en d1
    Position q("4k3/8/8/8/8/8/8/RK6 w A - 0 1");
    const Move ooo = q.parseUci("b1a1");
    check(ooo && ooo.isCastle() && q.toSan(ooo) == "O-O-O", "960: enroque largo rey→torre");
    check(q.toUci(ooo) == "b1a1", "960: UCI del enroque es rey→torre");
    const uint64_t h = q.hash();
    q.makeMove(ooo);
    check(q.fen() == "4k3/8/8/8/8/8/8/2KR4 b - - 1 1", "960: posición tras O-O-O: " + q.fen());
    check(Position(q.fen()).hash() == q.hash(), "960: hash incremental tras O-O-O");
    q.unmakeMove(ooo);
    check(q.fen() == "4k3/8/8/8/8/8/8/RK6 w Q - 0 1" && q.hash() == h, "960: deshacer O-O-O");

    // Rey→destino también vale, salvo que sea otra jugada legal (aquí Kc1 no existe: son dos casillas)
    Position far("4k3/8/8/8/8/8/8/1R2K3 w B - 0 1");
    check(far.parseUci("e1c1") && far.parseUci("e1c1") == far.parseUci("e1b1"), "960: rey→destino aceptado");

    // Rey g1 y torre h1: en O-O el rey no se mueve
    Position k("4k3/8/8/8/8/8/8/6KR w H - 0 1");
    const Move oo = k.parseUci("g1h1");
    check(oo && oo.isCastle() && k.toSan(oo) == "O-O", "960: enroque corto con el rey ya en g1");
    k.makeMove(oo);
    check(k.fen() == "4k3/8/8/8/8/8/8/5RK1 b - - 1 1", "960: posición tras O-O: " + k.fen());
    k.unmakeMove(oo);
    check(k.fen() == "4k3/8/8/8/8/8/8/6KR w K - 0 1", "960: deshacer O-O");

    // La torre de c1 tapa el jaque de la torre de a1: enrocar largo dejaría el rey en c1 atacado
    Position pinned("4k3/8/8/8/8/8/8/r1RK4 w C - 0 1");
    check(!pinned.parseUci("d1c1"), "960: enroque ilegal si la torre tapaba un ataque");

    // Hash incremental en todo el árbol de una posición con ambos enroques posibles
    Position open("1r2k1r1/pppppppp/8/8/8/8/PPPPPPPP/1R2K1R1 w GBgb - 0 1");
    check(open.fen() == "1r2k1r1/pppppppp/8/8/8/8/PPPPPPPP/1R2K1R1 w KQkq - 0 1", "X-FEN normaliza a KQkq: " + open.fen());
    check(hashCheckRecursive(open, 3) == 0, "960: hash incremental en el árbol");
}

}  // namespace

int main() {
    initTables();
    std::cout << "Tests del núcleo\n";
    testFenRoundTrip();
    testGameEnd();
    testSan();
    testZobrist();
    testChess960();
    testPerft();
    if (failures) {
        std::cerr << failures << " fallo(s)\n";
        return EXIT_FAILURE;
    }
    std::cout << "Todos los tests pasan\n";
    return EXIT_SUCCESS;
}
