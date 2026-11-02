#pragma once

#include "core/position.h"

namespace chess {

enum class GameResult { ONGOING, WHITE_WINS, BLACK_WINS, DRAW };

enum class GameEndReason {
    NONE,
    CHECKMATE,
    STALEMATE,
    THREEFOLD_REPETITION,
    FIFTY_MOVES,
    INSUFFICIENT_MATERIAL,
};

struct GameStatus {
    GameResult result = GameResult::ONGOING;
    GameEndReason reason = GameEndReason::NONE;
};

GameStatus gameStatus(const Position& pos);

const char* resultToString(GameResult r);   // "1-0", "0-1", "1/2-1/2", "*"
const char* reasonToString(GameEndReason r);

}  // namespace chess
