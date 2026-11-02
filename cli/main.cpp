// Herramienta de línea de comandos para desarrollo: perft, divide y visualización.
#include <chrono>
#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>

#include "core/movegen.h"
#include "core/position.h"

using namespace chess;

namespace {

void usage() {
    std::cout << "Uso:\n"
                 "  chess_cli perft <profundidad> [fen]\n"
                 "  chess_cli divide <profundidad> [fen]\n"
                 "  chess_cli show [fen]\n";
}

std::string joinFen(const std::vector<std::string>& args, std::size_t start) {
    if (args.size() <= start) return kStartFen;
    std::string fen;
    for (std::size_t i = start; i < args.size(); ++i) fen += (i > start ? " " : "") + args[i];
    return fen;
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
                std::cout << m.toUci() << ": " << n << "\n";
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

    usage();
    return 1;
}
