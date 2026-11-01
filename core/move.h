#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>

#include "types.h"

namespace chess {

// Movimiento codificado en 16 bits: origen (6) | destino (6) << 6 | flags (4) << 12
class Move {
public:
    enum Flag : uint16_t {
        QUIET = 0,
        DOUBLE_PUSH = 1,
        KING_CASTLE = 2,
        QUEEN_CASTLE = 3,
        CAPTURE = 4,
        EN_PASSANT = 5,
        PROMO_N = 8, PROMO_B = 9, PROMO_R = 10, PROMO_Q = 11,
        PROMO_CAPTURE_N = 12, PROMO_CAPTURE_B = 13, PROMO_CAPTURE_R = 14, PROMO_CAPTURE_Q = 15
    };

    constexpr Move() = default;
    constexpr Move(int from, int to, int flag = QUIET)
        : data_(uint16_t(from | (to << 6) | (flag << 12))) {}

    static constexpr Move none() { return Move(); }
    static constexpr Move fromRaw(uint16_t raw) { Move m; m.data_ = raw; return m; }

    constexpr Square from() const { return Square(data_ & 63); }
    constexpr Square to() const { return Square((data_ >> 6) & 63); }
    constexpr int flag() const { return data_ >> 12; }
    constexpr uint16_t raw() const { return data_; }

    constexpr bool isCapture() const { return flag() & CAPTURE; }
    constexpr bool isPromotion() const { return flag() & 8; }
    constexpr bool isCastle() const { return flag() == KING_CASTLE || flag() == QUEEN_CASTLE; }
    constexpr bool isEnPassant() const { return flag() == EN_PASSANT; }
    constexpr PieceType promotionType() const { return PieceType(KNIGHT + (flag() & 3)); }

    constexpr bool operator==(const Move& o) const { return data_ == o.data_; }
    constexpr bool operator!=(const Move& o) const { return data_ != o.data_; }
    constexpr explicit operator bool() const { return data_ != 0; }

    // Notación UCI: e2e4, e7e8q
    std::string toUci() const {
        if (!*this) return "0000";
        std::string s = squareToString(from()) + squareToString(to());
        if (isPromotion()) s += "nbrq"[flag() & 3];
        return s;
    }

private:
    uint16_t data_ = 0;
};

// Lista de movimientos en la pila (sin asignaciones dinámicas)
class MoveList {
public:
    static constexpr std::size_t kMaxMoves = 256;

    void push(Move m) { moves_[size_++] = m; }
    std::size_t size() const { return size_; }
    bool empty() const { return size_ == 0; }
    void clear() { size_ = 0; }

    Move& operator[](std::size_t i) { return moves_[i]; }
    const Move& operator[](std::size_t i) const { return moves_[i]; }

    Move* begin() { return moves_.data(); }
    Move* end() { return moves_.data() + size_; }
    const Move* begin() const { return moves_.data(); }
    const Move* end() const { return moves_.data() + size_; }

private:
    std::array<Move, kMaxMoves> moves_{};
    std::size_t size_ = 0;
};

}  // namespace chess
