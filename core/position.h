#pragma once

#include <iosfwd>
#include <string>
#include <vector>

#include "attacks.h"
#include "move.h"

namespace chess {

namespace zobrist {
extern uint64_t pieceSquare[12][64];
extern uint64_t castling[16];
extern uint64_t enPassantFile[8];
extern uint64_t sideToMove;
void init();
}  // namespace zobrist

// Inicializa todas las tablas globales (ataques, magics, Zobrist). Idempotente.
void initTables();

inline const std::string kStartFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// Posición inicial de Chess960 con numeración de Scharnagl (0..959; 518 es la normal)
std::string chess960Fen(int number);

// Información que no se puede reconstruir al deshacer un movimiento
struct StateInfo {
    uint64_t hash;
    Square enPassant;
    int castling;
    int halfmoveClock;
    Piece captured;
    Bitboard checkers;
};

class Position {
public:
    Position() { setFen(kStartFen); }
    explicit Position(const std::string& fen) { setFen(fen); }

    // Acepta FEN estándar, X-FEN (KQkq = torre más exterior) y Shredder-FEN (HAha).
    // Chess960 se activa solo si el enroque lo requiere, o forzándolo con `chess960`.
    bool setFen(const std::string& fen, bool chess960 = false);
    std::string fen() const;

    void makeMove(Move m);
    void unmakeMove(Move m);
    void makeNullMove();
    void unmakeNullMove();

    // --- Consultas ---
    Color sideToMove() const { return side_; }
    Piece pieceOn(int sq) const { return board_[sq]; }
    Bitboard pieces() const { return byColor_[WHITE] | byColor_[BLACK]; }
    Bitboard pieces(Color c) const { return byColor_[c]; }
    Bitboard pieces(PieceType pt) const { return byType_[pt]; }
    Bitboard pieces(Color c, PieceType pt) const { return byColor_[c] & byType_[pt]; }
    Bitboard pieces(PieceType a, PieceType b) const { return byType_[a] | byType_[b]; }
    Square kingSquare(Color c) const { return lsb(pieces(c, KING)); }

    uint64_t hash() const { return st().hash; }
    Square enPassant() const { return st().enPassant; }
    int castlingRights() const { return st().castling; }
    // Casilla inicial de la torre de cada derecho (WHITE_OO, WHITE_OOO, BLACK_OO, BLACK_OOO)
    Square castlingRookSquare(int right) const { return castlingRook_[rightIndex(right)]; }
    bool chess960() const { return chess960_; }
    int halfmoveClock() const { return st().halfmoveClock; }
    int fullmoveNumber() const { return 1 + gamePly_ / 2; }
    int ply() const { return int(history_.size()) - 1; }  // movimientos jugados desde setFen
    Bitboard checkers() const { return st().checkers; }
    bool inCheck() const { return st().checkers != 0; }

    Bitboard attackersTo(int sq, Bitboard occupied) const;
    bool isAttacked(int sq, Color by) const;

    // --- Fin de partida ---
    bool isRepetition(int times = 1) const;  // la posición ya apareció `times` veces antes
    bool isFiftyMoveDraw() const { return st().halfmoveClock >= 100; }
    bool hasInsufficientMaterial() const;

    // UCI de una jugada: en Chess960 el enroque se escribe rey→torre (e1h1), como hacen las GUIs
    std::string toUci(Move m) const;
    // Convierte una jugada en texto UCI a un Move legal (o Move::none()). Acepta ambos enroques.
    Move parseUci(const std::string& uci) const;
    std::string toSan(Move m) const;

private:
    void putPiece(Piece p, int sq);
    void removePiece(int sq);
    void movePiece(int from, int to);
    static int rightIndex(int right) { return right == WHITE_OO ? 0 : right == WHITE_OOO ? 1 : right == BLACK_OO ? 2 : 3; }
    const StateInfo& st() const { return history_.back(); }
    StateInfo& st() { return history_.back(); }

    Piece board_[64];
    Bitboard byType_[6];
    Bitboard byColor_[2];
    Color side_ = WHITE;
    int gamePly_ = 0;
    bool chess960_ = false;
    Square castlingRook_[4] = {H1, A1, H8, A8};
    int castlingMask_[64];  // derechos que se conservan al mover desde/hacia cada casilla
    std::vector<StateInfo> history_;
};

std::ostream& operator<<(std::ostream& os, const Position& pos);

}  // namespace chess
