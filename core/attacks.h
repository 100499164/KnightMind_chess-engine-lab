#pragma once

#include "bitboard.h"

namespace chess::attacks {

// Debe llamarse una vez antes de usar cualquier tabla (genera los magic bitboards)
void init();

struct Magic {
    Bitboard mask;
    Bitboard magic;
    Bitboard* table;
    int shift;

    unsigned index(Bitboard occupied) const {
        return unsigned(((occupied & mask) * magic) >> shift);
    }
};

extern Bitboard pawnAttacks[2][64];
extern Bitboard knightAttacks[64];
extern Bitboard kingAttacks[64];
extern Magic bishopMagics[64];
extern Magic rookMagics[64];
extern Bitboard between[64][64];  // casillas estrictamente entre a y b (si están alineadas)
extern Bitboard line[64][64];     // línea completa que pasa por a y b (si están alineadas)

inline Bitboard bishop(int sq, Bitboard occupied) {
    const Magic& m = bishopMagics[sq];
    return m.table[m.index(occupied)];
}

inline Bitboard rook(int sq, Bitboard occupied) {
    const Magic& m = rookMagics[sq];
    return m.table[m.index(occupied)];
}

inline Bitboard queen(int sq, Bitboard occupied) { return bishop(sq, occupied) | rook(sq, occupied); }

}  // namespace chess::attacks
