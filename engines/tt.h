#pragma once

#include <algorithm>
#include <cstdint>
#include <vector>

#include "core/move.h"
#include "engines/engine.h"

namespace chess {

enum class Bound : uint8_t { NONE, UPPER, LOWER, EXACT };

struct TTEntry {
    uint64_t key = 0;
    uint16_t move = 0;
    int16_t score = 0;
    int16_t staticEval = 0;
    uint8_t depth = 0;
    Bound bound = Bound::NONE;
};

// Tabla de transposición con reemplazo por profundidad (cubos de una entrada)
class TranspositionTable {
public:
    explicit TranspositionTable(std::size_t megabytes = 16) { resize(megabytes); }

    void resize(std::size_t megabytes) {
        std::size_t count = megabytes * 1024 * 1024 / sizeof(TTEntry);
        std::size_t pow2 = 1;
        while (pow2 * 2 <= count) pow2 *= 2;
        table_.assign(pow2, TTEntry{});
        mask_ = pow2 - 1;
    }

    void clear() { std::fill(table_.begin(), table_.end(), TTEntry{}); }

    const TTEntry* probe(uint64_t key) const {
        const TTEntry& e = table_[key & mask_];
        return e.key == key && e.bound != Bound::NONE ? &e : nullptr;
    }

    void store(uint64_t key, Move move, int score, int staticEval, int depth, Bound bound, int ply) {
        TTEntry& e = table_[key & mask_];
        // Conservar la jugada antigua si la nueva búsqueda no encontró ninguna
        if (!move && e.key == key) move = Move::fromRaw(e.move);
        if (e.key != key || depth >= e.depth || bound == Bound::EXACT) {
            e.key = key;
            e.move = move.raw();
            e.score = int16_t(scoreToTT(score, ply));
            e.staticEval = int16_t(staticEval);
            e.depth = uint8_t(depth < 0 ? 0 : depth);
            e.bound = bound;
        }
    }

    // Las puntuaciones de mate se guardan relativas al nodo, no a la raíz
    static int scoreToTT(int score, int ply) {
        return score > kMateBound ? score + ply : score < -kMateBound ? score - ply : score;
    }
    static int scoreFromTT(int score, int ply) {
        return score > kMateBound ? score - ply : score < -kMateBound ? score + ply : score;
    }

private:
    std::vector<TTEntry> table_;
    std::size_t mask_ = 0;
};

}  // namespace chess
