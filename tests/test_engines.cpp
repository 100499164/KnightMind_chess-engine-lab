// Tests de motores: todos devuelven jugadas legales y los de búsqueda encuentran mates conocidos.
#include <cstdlib>
#include <random>
#include <iostream>
#include <string>

#include "core/movegen.h"
#include "engines/analysis.h"
#include "engines/engine.h"
#include "engines/evolved.h"
#include "engines/explain.h"
#include "engines/nnue_engine.h"
#include "engines/pns.h"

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

// La posición actual ya apareció antes en la partida (repetición simple): no es tablas todavía y
// todos los motores deben seguir devolviendo una jugada legal.
void testRepeatedRoot() {
    for (const auto& e : availableEngines()) {
        auto engine = createEngine(e.id);
        Position pos;
        for (const char* uci : {"g1f3", "g8f6", "f3g1", "f6g8"}) pos.makeMove(pos.parseUci(uci));
        check(pos.isRepetition(1), "la posición de prueba debería ser una repetición");
        SearchLimits limits;
        limits.movetimeMs = 100;
        const Move m = engine->search(pos, limits, nullptr);
        check(isLegal(pos, m), e.id + " devuelve jugada ilegal en una posición repetida");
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
        {"nnue", "r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1", "d5f6"},
        {"nnue", "1k6/ppp5/8/8/8/8/5PPP/3R2K1 w - - 0 1", "d1d8"},
        {"alphazero", "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8"},
        {"alphabeta", "r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1", "d5f6"},
        {"alphabeta", "1k6/ppp5/8/8/8/8/5PPP/3R2K1 w - - 0 1", "d1d8"},
        {"pns", "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8"},
        {"pns", "r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1", "d5f6"},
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

// Cazamates debe demostrar el mate y su longitud exacta en medias jugadas
void testProofNumberSearch() {
    struct ProofCase {
        const char* fen;
        int plies;
    };
    const ProofCase cases[] = {
        {"6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", 1},
        {"r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1", 3},
        {"r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 1", 5},
    };
    PnsEngine pns;
    for (const auto& c : cases) {
        Position pos(c.fen);
        const std::string before = pos.fen();
        std::vector<Move> line;
        uint64_t nodes = 0;
        const bool proven = pns.prove(pos, 0, 5000, line, nodes);
        check(proven && int(line.size()) == c.plies,
              std::string("pns: mate en ") + std::to_string(c.plies) + " medias jugadas no demostrado en " + c.fen +
                  " (" + std::to_string(line.size()) + ")");
        check(pos.fen() == before, "pns no restaura la posición");
        // La línea debe ser legal y acabar en mate
        for (Move m : line) {
            if (!isLegal(pos, m)) {
                check(false, "pns: línea ilegal");
                break;
            }
            pos.makeMove(m);
        }
        MoveList replies;
        generateLegal(pos, replies);
        check(replies.empty() && pos.inCheck(), std::string("pns: la línea no acaba en mate en ") + c.fen);
    }
    // Sin mate: no debe "demostrar" nada en la posición inicial
    Position start;
    std::vector<Move> line;
    uint64_t nodes = 0;
    check(!pns.prove(start, 20000, 0, line, nodes), "pns demuestra un mate inexistente");
}

// Expone los ganchos protegidos para comprobar la actualización incremental del acumulador
class NnueProbe : public NnueEngine {
public:
    using NnueEngine::evaluate;
    using NnueEngine::onMake;
    using NnueEngine::onSearchStart;
    using NnueEngine::onUnmake;
};

void testNnueIncremental() {
    NnueProbe probe;
    check(probe.ready(), "la red NNUE embebida no es válida");
    if (!probe.ready()) return;
    const nnue::Network& net = *nnue::defaultNetwork();
    std::mt19937_64 rng(42);
    int mismatches = 0;
    const char* starts[] = {
        kStartFen.c_str(),
        "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",  // enroques
        "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",      // promociones
        "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",                              // al paso
        "1r2k1r1/pppppppp/8/8/8/8/PPPPPPPP/1R2K1R1 w KQkq - 0 1",                 // enroques 960
    };
    for (const char* fen : starts) {
        for (int game = 0; game < 20; ++game) {
            Position pos(fen);
            probe.onSearchStart(pos);
            std::vector<Move> played;
            for (int ply = 0; ply < 80; ++ply) {
                MoveList moves;
                generateLegal(pos, moves);
                if (moves.empty()) break;
                const Move m = moves[std::uniform_int_distribution<std::size_t>(0, moves.size() - 1)(rng)];
                probe.onMake(pos, m);
                pos.makeMove(m);
                played.push_back(m);
                nnue::Accumulator fresh;
                nnue::refresh(net, pos, fresh);
                if (probe.evaluate(pos) != nnue::evaluate(net, fresh, pos.sideToMove())) ++mismatches;
            }
            // Deshacer todo y comprobar que se vuelve a la evaluación inicial
            for (auto it = played.rbegin(); it != played.rend(); ++it) {
                pos.unmakeMove(*it);
                probe.onUnmake();
            }
            nnue::Accumulator fresh;
            nnue::refresh(net, pos, fresh);
            if (probe.evaluate(pos) != nnue::evaluate(net, fresh, pos.sideToMove())) ++mismatches;
        }
    }
    check(mismatches == 0, "acumulador NNUE incremental incoherente (" + std::to_string(mismatches) + " fallos)");
}

}  // namespace

void testExplainers() {
    const char* fens[] = {
        kStartFen.c_str(),
        "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",  // mate en 1: Qxf7#
        "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    };
    for (const char* fen : fens) {
        for (int depth = 1; depth <= 3; ++depth) {
            for (bool good : {true, false}) {
                Position pos;
                pos.setFen(fen);
                explain::AlphaBetaCounts c;
                const std::string json = explain::alphaBeta(pos, depth, 3, good, &c);
                check(c.rootValue == c.minimaxValue, std::string("alfa-beta = minimax en ") + fen);
                check(c.alphaBetaNodes <= c.minimaxNodes, std::string("alfa-beta no visita más nodos en ") + fen);
                check(pos.fen() == fen, "el explicador deja la posición intacta");
                check(json.front() == '{' && json.back() == '}', "JSON de alfa-beta");
            }
        }
    }
    // En la posición con mate en 1 la raíz vale mate
    {
        Position pos;
        pos.setFen(fens[1]);
        explain::AlphaBetaCounts c;
        explain::alphaBeta(pos, 1, 4, true, &c);
        check(c.rootValue >= 29000, "alfa-beta ve el mate en 1");
    }
    // MCTS: las visitas crecen y caben en el JSON; NNUE y política responden
    {
        Position pos;
        pos.setFen(kStartFen);
        const std::string json = explain::mcts(pos, 300);
        check(json.find("\"iteration\":300") != std::string::npos, "MCTS llega a la última iteración");
        check(pos.fen() == kStartFen, "MCTS deja la posición intacta");
        const std::string net = explain::nnue(pos);
        check(net.find("\"pieces\":[") != std::string::npos, "NNUE devuelve las aportaciones");
        const std::string pol = explain::policy(pos, 5);
        check(pol.find("\"legal\":20") != std::string::npos, "política sobre las 20 jugadas iniciales");
    }
}

// Número que sigue a `key` en un JSON plano (la primera vez que aparece)
int jsonInt(const std::string& json, const std::string& key) {
    const std::size_t at = json.find("\"" + key + "\":");
    return at == std::string::npos ? 0 : std::stoi(json.substr(at + key.size() + 3));
}

void testGuidedExplainers() {
    // El codicioso se come el peón defendido con la dama y no ve que la pierde
    {
        Position pos;
        pos.setFen("4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1");
        const std::string json = explain::greedy(pos);
        check(json.find("\"moves\":[{\"san\":\"Qxd5\"") != std::string::npos, "el codicioso prefiere Qxd5");
        check(json.find("\"reply\":\"exd5\"") != std::string::npos, "el codicioso no ve exd5");
        check(jsonInt(json, "net") < 0, "tras exd5 el balance es negativo");
        check(pos.fen() == "4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1", "el codicioso deja la posición intacta");
    }
    // Minimax completo: mismo valor que alfa-beta y ningún nodo podado
    const char* fens[] = {
        kStartFen.c_str(),
        "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
        "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    };
    for (const char* fen : fens) {
        for (int depth = 1; depth <= 3; ++depth) {
            Position pos;
            pos.setFen(fen);
            explain::AlphaBetaCounts c;
            explain::alphaBeta(pos, depth, 3, true, &c);
            const std::string json = explain::minimaxTree(pos, depth, 3);
            check(jsonInt(json, "value") == c.minimaxValue, std::string("minimax completo = alfa-beta en ") + fen);
            check(jsonInt(json, "alphaBetaNodes") == c.minimaxNodes, "minimax completo visita todos los nodos");
            check(json.find("\"pruned\":true") == std::string::npos, "minimax completo no poda");
        }
    }
    // La evaluación evolutiva desglosada suma exactamente lo mismo que la evaluación
    for (const char* fen : fens) {
        Position pos;
        pos.setFen(fen);
        const evolved::Genome& g = evolved::defaultGenome();
        evolved::Terms terms;
        evolved::evaluateTerms(pos, g, terms);
        const Color us = pos.sideToMove();
        int mg = 0, eg = 0;
        for (int t = 0; t < evolved::kNumTerms; ++t) {
            mg += terms.mg[us][t] - terms.mg[~us][t];
            eg += terms.eg[us][t] - terms.eg[~us][t];
        }
        const int blended = (mg * terms.phase + eg * (evolved::kMaxPhase - terms.phase)) / evolved::kMaxPhase;
        check(blended == evolved::evaluate(pos, g), std::string("los términos evolutivos suman la evaluación en ") + fen);
        check(explain::evolvedTerms(pos).find("\"terms\":[") != std::string::npos, "JSON de la evaluación evolutiva");
    }
    // Números de prueba: demuestra el mate en 2 (3 medias jugadas) con la línea completa, y no en la inicial
    {
        Position pos("r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1");
        const std::string json = explain::pns(pos, 20000, 5);
        check(json.find("\"result\":\"proven\"") != std::string::npos, "pns didáctico demuestra el mate en 2");
        const std::size_t from = json.find("\"line\":["), to = json.find("\"snapshots\":");
        const std::string line = json.substr(from, to - from);
        std::size_t moves = 0;
        for (std::size_t at = line.find("\"uci\""); at != std::string::npos; at = line.find("\"uci\"", at + 1)) ++moves;
        check(moves == 3, "la línea demostrada tiene 3 medias jugadas (" + std::to_string(moves) + ")");
        Position start;
        check(explain::pns(start, 3000, 5).find("\"result\":\"proven\"") == std::string::npos, "pns didáctico no inventa mates");
    }
    // PUCT: las visitas de los hijos de la raíz suman las simulaciones
    {
        Position pos;
        const std::string json = explain::puct(pos, 40);
        const std::size_t last = json.rfind("\"simulation\":");
        check(std::stoi(json.substr(last + 13)) == 40, "PUCT llega a 40 simulaciones");
        int visits = 0;
        for (std::size_t at = json.find("\"visits\":", last); at != std::string::npos; at = json.find("\"visits\":", at + 1))
            visits += std::stoi(json.substr(at + 9));
        // Se muestran los 8 más visitados: suman como mucho las 40 simulaciones
        check(visits > 0 && visits <= 40, "visitas de PUCT coherentes (" + std::to_string(visits) + ")");
        check(pos.fen() == kStartFen, "PUCT deja la posición intacta");
    }
}

void testExcludedRootMoves() {
    NnueEngine engine;
    Position pos;
    SearchLimits limits;
    limits.depth = 6;
    const Move best = engine.search(pos, limits, nullptr);
    limits.excluded = {best};
    const Move second = engine.search(pos, limits, nullptr);
    check(second && second != best && isLegal(pos, second), "excluir la mejor jugada da otra jugada legal");
    // Si se excluyen todas menos una, es la que se juega
    MoveList moves;
    generateLegal(pos, moves);
    limits.excluded.assign(moves.begin() + 1, moves.end());
    check(engine.search(pos, limits, nullptr) == moves[0], "solo queda la jugada no excluida");
    limits.excluded.assign(moves.begin(), moves.end());
    check(!engine.search(pos, limits, nullptr), "todas excluidas: no hay jugada");
    check(pos.fen() == kStartFen, "la búsqueda con exclusiones deja la posición intacta");
}

void testMoveFacts() {
    auto facts = [](const std::string& fen, const std::string& uci, const std::string& bestPv = "") {
        Position pos(fen);
        const Move m = pos.parseUci(uci);
        const std::string json = analysis::moveFacts(pos, m, analysis::parseLine(pos, bestPv), {});
        check(pos.fen() == fen, "los hechos dejan la posición intacta: " + fen);
        return json;
    };
    auto seeOf = [](const std::string& fen, const std::string& uci) {
        Position pos(fen);
        return analysis::see(pos, pos.parseUci(uci));
    };
    check(seeOf("4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1", "e4d5") == 100, "SEE: peón sin defensa");
    check(seeOf("4k3/2p5/3p4/8/4N3/8/8/4K3 w - - 0 1", "e4d6") == -200, "SEE: caballo por peón defendido");
    check(seeOf("4k3/8/3r4/8/3R4/8/3R4/4K3 w - - 0 1", "d4d6") == 500, "SEE: torre sin defensa");
    check(seeOf("3rk3/8/3r4/8/3R4/8/3R4/4K3 w - - 0 1", "d4d6") == 500, "SEE: torres dobladas por los dos lados");

    const std::string queen = facts("4k3/8/4p3/8/8/8/8/3QK3 w - - 0 1", "d1d5");
    check(queen.find(R"("hangs":[{"piece":"q","square":"d5")") != std::string::npos, "la dama queda colgando");
    const std::string fork = facts("r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1", "b5c7");
    check(fork.find(R"("fork":[{)") != std::string::npos && fork.find(R"("check":true)") != std::string::npos,
          "horquilla de caballo al rey y la torre");
    check(fork.find(R"("hangs":[])") != std::string::npos, "el caballo de la horquilla no cuelga");
    const std::string greek = facts("rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1", "d3h7");
    check(greek.find(R"("sacrifice":{"piece":"b")") != std::string::npos, "el regalo griego es un sacrificio");
    const std::string trade = facts("4k3/8/3n4/8/4N3/8/8/4K3 w - - 0 1", "e4d6");
    check(trade.find(R"("sacrifice":null)") != std::string::npos && trade.find(R"("hangs":[])") != std::string::npos,
          "capturar una pieza sin defensa no es sacrificio ni la deja colgando");
    const std::string missed = facts("r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", "d2d3", "h5f7");
    check(missed.find(R"("bestGain":100)") != std::string::npos, "la mejor línea gana el peón de f7");

    // Mejor y segunda mejor jugada
    NnueEngine engine;
    Position pos("r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4");
    const std::string json = analysis::analyzePosition(engine, pos, 300, 150);
    check(json.find(R"("uci":"h5f7","san":"Qxf7#")") != std::string::npos, "la mejor es Qxf7#");
    check(json.find(R"("mate":1)") != std::string::npos, "mate en 1");
    check(json.find(R"("second":{"uci":)") != std::string::npos, "hay segunda mejor jugada");
}

int main() {
    initTables();
    std::cout << "Tests de motores\n";
    testLegalMoves();
    testRepeatedRoot();
    testMates();
    testProofNumberSearch();
    testNnueIncremental();
    testExplainers();
    testGuidedExplainers();
    testExcludedRootMoves();
    testMoveFacts();
    if (failures) {
        std::cerr << failures << " fallo(s)\n";
        return EXIT_FAILURE;
    }
    std::cout << "Todos los tests pasan\n";
    return EXIT_SUCCESS;
}
