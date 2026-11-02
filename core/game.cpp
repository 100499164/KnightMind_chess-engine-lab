#include "core/game.h"

#include "core/movegen.h"

namespace chess {

GameStatus gameStatus(const Position& pos) {
    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) {
        if (pos.inCheck())
            return {pos.sideToMove() == WHITE ? GameResult::BLACK_WINS : GameResult::WHITE_WINS,
                    GameEndReason::CHECKMATE};
        return {GameResult::DRAW, GameEndReason::STALEMATE};
    }
    if (pos.hasInsufficientMaterial()) return {GameResult::DRAW, GameEndReason::INSUFFICIENT_MATERIAL};
    if (pos.isFiftyMoveDraw()) return {GameResult::DRAW, GameEndReason::FIFTY_MOVES};
    if (pos.isRepetition(2)) return {GameResult::DRAW, GameEndReason::THREEFOLD_REPETITION};
    return {};
}

const char* resultToString(GameResult r) {
    switch (r) {
        case GameResult::WHITE_WINS: return "1-0";
        case GameResult::BLACK_WINS: return "0-1";
        case GameResult::DRAW: return "1/2-1/2";
        default: return "*";
    }
}

const char* reasonToString(GameEndReason r) {
    switch (r) {
        case GameEndReason::CHECKMATE: return "checkmate";
        case GameEndReason::STALEMATE: return "stalemate";
        case GameEndReason::THREEFOLD_REPETITION: return "threefold repetition";
        case GameEndReason::FIFTY_MOVES: return "fifty-move rule";
        case GameEndReason::INSUFFICIENT_MATERIAL: return "insufficient material";
        default: return "";
    }
}

}  // namespace chess
