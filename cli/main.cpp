// Herramienta de línea de comandos para desarrollo: perft, búsqueda, partidas entre motores.
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <random>
#include <string>
#include <vector>

#include "cli/arena.h"
#include "cli/calibrate.h"
#include "cli/puzzles.h"
#include "cli/datagen.h"
#include "cli/evolve.h"
#include "cli/tournament.h"
#include "core/game.h"
#include "core/movegen.h"
#include "core/position.h"
#include "engines/analysis.h"
#include "engines/engine.h"
#include "engines/eval_classic.h"
#include "engines/evolved.h"
#include "nn/nnue.h"

using namespace chess;

namespace {

void usage() {
    std::cout << "Uso:\n"
                 "  chess_cli perft <profundidad> [fen]\n"
                 "  chess_cli divide <profundidad> [fen]\n"
                 "  chess_cli show [fen]\n"
                 "  chess_cli chess960 <0-959>\n"
                 "  chess_cli engines\n"
                 "  chess_cli eval [fen]\n"
                 "  chess_cli search <motor> [--depth N] [--movetime ms] [--fen FEN]\n"
                 "  chess_cli analyze [--movetime ms] [--fen FEN]           (mejor y segunda mejor jugada)\n"
                 "  chess_cli facts <jugada uci> [--fen FEN] [--best \"pv uci\"]  (hechos de una jugada)\n"
                 "  chess_cli match <motorA> <motorB> [--games N] [--movetime ms] [--depth N] [--seed S]\n"
                 "  chess_cli evolve [--pop N] [--gens N] [--games N] [--nodes N] [--threads T] [--out genoma.txt] [--log evolucion.json]\n"
                 "  chess_cli tournament [--engines a,b,c] [--games N] [--movetime ms] [--threads T] [--out resultados.json]\n"
                 "  chess_cli calibrate [--games N] [--movetime ms] [--nodes N] [--threads T] [--skip random] [--out accuracy-elo.json]\n"
                 "  chess_cli puzzles [--count N] [--movetime ms] [--nodes N] [--threads T] [--seed S] [--out puzzles.json]\n"
                 "  chess_cli datagen [--out fichero] [--games N] [--threads T] [--nodes N] [--seed S] [--format nnue|policy] [--engine id]\n";
}

std::string joinFen(const std::vector<std::string>& args, std::size_t start) {
    if (args.size() <= start) return kStartFen;
    std::string fen;
    for (std::size_t i = start; i < args.size(); ++i) fen += (i > start ? " " : "") + args[i];
    return fen;
}

std::string formatScore(int score) {
    if (isMateScore(score)) return "mate " + std::to_string(mateInMoves(score));
    return "cp " + std::to_string(score);
}

int cmdSearch(const std::vector<std::string>& args) {
    if (args.size() < 2) {
        usage();
        return 1;
    }
    auto engine = createEngine(args[1]);
    if (!engine) {
        std::cerr << "Motor desconocido: " << args[1] << "\n";
        return 1;
    }
    Position pos;
    if (!pos.setFen(cliOption(args, "--fen", kStartFen))) {
        std::cerr << "FEN inválido\n";
        return 1;
    }
    SearchLimits limits;
    limits.depth = std::stoi(cliOption(args, "--depth", "0"));
    limits.movetimeMs = std::stoi(cliOption(args, "--movetime", "0"));
    if (!limits.depth && !limits.movetimeMs) limits.movetimeMs = 2000;

    const Move best = engine->search(pos, limits, [&](const SearchInfo& info) {
        std::cout << "depth " << info.depth << " seldepth " << info.seldepth << " score "
                  << formatScore(info.score) << " nodes " << info.nodes << " time " << info.timeMs
                  << " nps " << (info.timeMs ? info.nodes * 1000 / info.timeMs : 0) << " pv";
        Position p = pos;
        for (Move m : info.pv) {
            std::cout << ' ' << p.toSan(m);
            p.makeMove(m);
        }
        std::cout << "\n";
    });
    std::cout << "bestmove " << pos.toUci(best) << "\n";
    return 0;
}

int cmdMatch(const std::vector<std::string>& args) {
    if (args.size() < 3) {
        usage();
        return 1;
    }
    auto a = createEngine(args[1]);
    auto b = createEngine(args[2]);
    if (!a || !b) {
        std::cerr << "Motor desconocido\n";
        return 1;
    }
    const int games = std::stoi(cliOption(args, "--games", "20"));
    SearchLimits limits;
    limits.movetimeMs = std::stoi(cliOption(args, "--movetime", "100"));
    limits.depth = std::stoi(cliOption(args, "--depth", "0"));
    std::mt19937_64 rng(std::stoull(cliOption(args, "--seed", "1")));

    int winsA = 0, winsB = 0, draws = 0;
    Position opening;
    for (int g = 0; g < games; ++g) {
        // Cada apertura se juega dos veces, cambiando los colores
        if (g % 2 == 0) opening = randomOpening(rng, 6);
        const bool aIsWhite = g % 2 == 0;
        GameEndReason reason;
        const GameResult r = aIsWhite ? playGame(*a, *b, opening, limits, reason)
                                      : playGame(*b, *a, opening, limits, reason);
        if (r == GameResult::DRAW) ++draws;
        else if ((r == GameResult::WHITE_WINS) == aIsWhite) ++winsA;
        else ++winsB;
        std::cout << "Partida " << std::setw(3) << g + 1 << ": " << (aIsWhite ? a->id() : b->id()) << " - "
                  << (aIsWhite ? b->id() : a->id()) << "  " << resultToString(r) << "  ("
                  << (reason == GameEndReason::NONE ? "adjudicated" : reasonToString(reason)) << ")\n";
    }

    const double score = (winsA + 0.5 * draws) / games;
    std::cout << "\n" << a->id() << " vs " << b->id() << ": +" << winsA << " =" << draws << " -" << winsB
              << "  (" << std::fixed << std::setprecision(1) << score * 100 << "%)\n";
    if (score > 0 && score < 1)
        std::cout << "Diferencia Elo estimada: " << std::showpos << int(-400 * std::log10(1 / score - 1))
                  << std::noshowpos << "\n";
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    std::vector<std::string> args(argv + 1, argv + argc);
    if (args.empty()) {
        usage();
        return 1;
    }
    initTables();

    const std::string& cmd = args[0];
    if (cmd == "perft" || cmd == "divide") {
        if (args.size() < 2) {
            usage();
            return 1;
        }
        const int depth = std::atoi(args[1].c_str());
        Position pos;
        if (!pos.setFen(joinFen(args, 2))) {
            std::cerr << "FEN inválido\n";
            return 1;
        }

        const auto start = std::chrono::steady_clock::now();
        uint64_t total = 0;
        if (cmd == "divide") {
            MoveList moves;
            generateLegal(pos, moves);
            for (Move m : moves) {
                pos.makeMove(m);
                const uint64_t n = perft(pos, depth - 1);
                pos.unmakeMove(m);
                std::cout << pos.toUci(m) << ": " << n << "\n";
                total += n;
            }
        } else {
            total = perft(pos, depth);
        }
        const double secs =
            std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count();
        std::cout << "\nNodos: " << total << "\nTiempo: " << secs << " s\nNPS: "
                  << uint64_t(total / (secs > 0 ? secs : 1e-9)) << "\n";
        return 0;
    }

    if (cmd == "show") {
        Position pos;
        if (!pos.setFen(joinFen(args, 1))) {
            std::cerr << "FEN inválido\n";
            return 1;
        }
        std::cout << pos;
        MoveList moves;
        generateLegal(pos, moves);
        std::cout << "Movimientos legales (" << moves.size() << "):";
        for (Move m : moves) std::cout << ' ' << pos.toSan(m);
        std::cout << "\n";
        return 0;
    }

    if (cmd == "chess960") {
        if (args.size() < 2) {
            usage();
            return 1;
        }
        std::cout << chess960Fen(std::atoi(args[1].c_str())) << "\n";
        return 0;
    }

    if (cmd == "engines") {
        for (const auto& e : availableEngines()) std::cout << e.id << " - " << e.name << ": " << e.description << "\n";
        return 0;
    }
    if (cmd == "eval") {
        Position pos;
        if (!pos.setFen(joinFen(args, 1))) {
            std::cerr << "FEN inválido\n";
            return 1;
        }
        std::cout << "clásica: " << eval::evaluate(pos) << "\n";
        if (const nnue::Network* net = nnue::defaultNetwork()) {
            nnue::Accumulator acc;
            nnue::refresh(*net, pos, acc);
            std::cout << "nnue:    " << nnue::evaluate(*net, acc, pos.sideToMove()) << "\n";
        } else {
            std::cout << "nnue:    (red no válida)\n";
        }
        std::cout << "evolutiva: " << evolved::evaluate(pos, evolved::defaultGenome()) << "\n";
        return 0;
    }
    if (cmd == "search") return cmdSearch(args);
    if (cmd == "analyze" || cmd == "facts") {
        Position pos;
        if (!pos.setFen(cliOption(args, "--fen", kStartFen))) {
            std::cerr << "FEN inválido\n";
            return 1;
        }
        if (cmd == "analyze") {
            auto engine = createEngine("nnue");
            const int ms = std::stoi(cliOption(args, "--movetime", "1000"));
            std::cout << analysis::analyzePosition(*engine, pos, ms * 7 / 10, ms * 3 / 10) << "\n";
            return 0;
        }
        const Move m = args.size() > 1 ? pos.parseUci(args[1]) : Move::none();
        if (!m) {
            std::cerr << "Jugada ilegal\n";
            return 1;
        }
        std::cout << analysis::moveFacts(pos, m, analysis::parseLine(pos, cliOption(args, "--best", "")), {}) << "\n";
        return 0;
    }
    if (cmd == "match") return cmdMatch(args);
    if (cmd == "evolve") return cmdEvolve(args);
    if (cmd == "tournament") return cmdTournament(args);
    if (cmd == "calibrate") return cmdCalibrate(args);
    if (cmd == "puzzles") return cmdPuzzles(args);
    if (cmd == "datagen") {
        DatagenOptions opt;
        opt.outPath = cliOption(args, "--out", opt.outPath);
        opt.games = std::stoi(cliOption(args, "--games", std::to_string(opt.games)));
        opt.threads = std::stoi(cliOption(args, "--threads", std::to_string(opt.threads)));
        opt.nodes = std::stoull(cliOption(args, "--nodes", std::to_string(opt.nodes)));
        opt.seed = std::stoull(cliOption(args, "--seed", std::to_string(opt.seed)));
        opt.policy = cliOption(args, "--format", "nnue") == "policy";
        opt.engine = cliOption(args, "--engine", opt.engine);
        return runDatagen(opt);
    }

    usage();
    return 1;
}
