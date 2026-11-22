#include "cli/arena.h"

#include "core/movegen.h"

namespace chess {

std::string cliOption(const std::vector<std::string>& args, const std::string& name, const std::string& def) {
    for (std::size_t i = 0; i + 1 < args.size(); ++i)
        if (args[i] == name) return args[i + 1];
    return def;
}

Position randomOpening(std::mt19937_64& rng, int plies) {
    while (true) {
        Position pos;
        bool ok = true;
        for (int i = 0; i < plies && ok; ++i) {
            MoveList moves;
            generateLegal(pos, moves);
            if (moves.empty()) ok = false;
            else pos.makeMove(moves[std::uniform_int_distribution<std::size_t>(0, moves.size() - 1)(rng)]);
        }
        if (ok && gameStatus(pos).result == GameResult::ONGOING) return Position(pos.fen());
    }
}

GameResult playGame(Engine& white, Engine& black, const Position& start, const SearchLimits& limits,
                    GameEndReason& reason, int maxPlies) {
    Position pos = start;
    white.newGame();
    black.newGame();
    for (int ply = 0; ply < maxPlies; ++ply) {
        const GameStatus status = gameStatus(pos);
        if (status.result != GameResult::ONGOING) {
            reason = status.reason;
            return status.result;
        }
        Engine& side = pos.sideToMove() == WHITE ? white : black;
        const Move m = side.search(pos, limits, nullptr);
        pos.makeMove(m);
    }
    reason = GameEndReason::NONE;
    return GameResult::DRAW;
}

}  // namespace chess
