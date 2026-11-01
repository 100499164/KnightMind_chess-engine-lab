#pragma once

#include <bit>

#include "types.h"

namespace chess {

constexpr Bitboard FILE_A = 0x0101010101010101ULL;
constexpr Bitboard FILE_H = FILE_A << 7;
constexpr Bitboard RANK_1 = 0xFFULL;
constexpr Bitboard RANK_2 = RANK_1 << 8;
constexpr Bitboard RANK_4 = RANK_1 << 24;
constexpr Bitboard RANK_5 = RANK_1 << 32;
constexpr Bitboard RANK_7 = RANK_1 << 48;
constexpr Bitboard RANK_8 = RANK_1 << 56;

constexpr Bitboard squareBB(int sq) { return 1ULL << sq; }
constexpr Bitboard fileBB(int file) { return FILE_A << file; }
constexpr Bitboard rankBB(int rank) { return RANK_1 << (rank * 8); }

inline int popcount(Bitboard b) { return std::popcount(b); }
inline Square lsb(Bitboard b) { return Square(std::countr_zero(b)); }
inline Square msb(Bitboard b) { return Square(63 - std::countl_zero(b)); }

inline Square popLsb(Bitboard& b) {
    Square s = lsb(b);
    b &= b - 1;
    return s;
}

constexpr bool moreThanOne(Bitboard b) { return b & (b - 1); }

enum Direction : int { NORTH = 8, SOUTH = -8, EAST = 1, WEST = -1,
                       NORTH_EAST = 9, NORTH_WEST = 7, SOUTH_EAST = -7, SOUTH_WEST = -9 };

template <Direction D>
constexpr Bitboard shift(Bitboard b) {
    if constexpr (D == NORTH) return b << 8;
    else if constexpr (D == SOUTH) return b >> 8;
    else if constexpr (D == EAST) return (b & ~FILE_H) << 1;
    else if constexpr (D == WEST) return (b & ~FILE_A) >> 1;
    else if constexpr (D == NORTH_EAST) return (b & ~FILE_H) << 9;
    else if constexpr (D == NORTH_WEST) return (b & ~FILE_A) << 7;
    else if constexpr (D == SOUTH_EAST) return (b & ~FILE_H) >> 7;
    else return (b & ~FILE_A) >> 9;
}

}  // namespace chess
