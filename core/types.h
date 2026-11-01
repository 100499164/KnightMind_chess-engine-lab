#pragma once

#include <cstdint>
#include <string>

namespace chess {

using Bitboard = uint64_t;

enum Color : int { WHITE = 0, BLACK = 1 };
constexpr Color operator~(Color c) { return Color(c ^ 1); }

enum PieceType : int { PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, NO_PIECE_TYPE };

enum Piece : int {
    W_PAWN, W_KNIGHT, W_BISHOP, W_ROOK, W_QUEEN, W_KING,
    B_PAWN, B_KNIGHT, B_BISHOP, B_ROOK, B_QUEEN, B_KING,
    NO_PIECE
};

constexpr Piece makePiece(Color c, PieceType pt) { return Piece(c * 6 + pt); }
constexpr PieceType typeOf(Piece p) { return PieceType(p % 6); }
constexpr Color colorOf(Piece p) { return Color(p / 6); }

// Casillas: a1 = 0, b1 = 1, ..., h8 = 63
enum Square : int {
    A1, B1, C1, D1, E1, F1, G1, H1,
    A2, B2, C2, D2, E2, F2, G2, H2,
    A3, B3, C3, D3, E3, F3, G3, H3,
    A4, B4, C4, D4, E4, F4, G4, H4,
    A5, B5, C5, D5, E5, F5, G5, H5,
    A6, B6, C6, D6, E6, F6, G6, H6,
    A7, B7, C7, D7, E7, F7, G7, H7,
    A8, B8, C8, D8, E8, F8, G8, H8,
    NO_SQUARE = 64
};

constexpr int fileOf(int sq) { return sq & 7; }
constexpr int rankOf(int sq) { return sq >> 3; }
constexpr Square makeSquare(int file, int rank) { return Square(rank * 8 + file); }
constexpr Square relativeSquare(Color c, int sq) { return Square(c == WHITE ? sq : sq ^ 56); }

enum CastlingRight : int {
    NO_CASTLING = 0,
    WHITE_OO = 1, WHITE_OOO = 2,
    BLACK_OO = 4, BLACK_OOO = 8,
    ALL_CASTLING = 15
};

inline std::string squareToString(int sq) {
    return std::string{char('a' + fileOf(sq)), char('1' + rankOf(sq))};
}

inline Square stringToSquare(const std::string& s) {
    if (s.size() < 2 || s[0] < 'a' || s[0] > 'h' || s[1] < '1' || s[1] > '8') return NO_SQUARE;
    return makeSquare(s[0] - 'a', s[1] - '1');
}

}  // namespace chess
