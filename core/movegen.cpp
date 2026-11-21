#include "movegen.h"

#include <algorithm>

#include "position.h"

namespace chess {

namespace {

// Generador de movimientos totalmente legal:
//  - con jaque doble solo se mueve el rey
//  - con jaque simple los destinos se restringen a capturar o interponerse
//  - las piezas clavadas solo se mueven sobre la línea de la clavada
//  - el rey nunca entra en casillas atacadas (calculadas sin el propio rey)
class Generator {
public:
    Generator(const Position& pos, MoveList& list, GenType type)
        : pos_(pos), list_(list), type_(type), us_(pos.sideToMove()), them_(~us_) {
        occupied_ = pos.pieces();
        ksq_ = pos.kingSquare(us_);
        checkers_ = pos.checkers();
        computePins();
    }

    void run() {
        generateKingMoves();
        if (moreThanOne(checkers_)) return;

        // Casillas permitidas para piezas que no son el rey
        Bitboard targets = ~pos_.pieces(us_);
        if (checkers_) targets &= attacks::between[ksq_][lsb(checkers_)] | checkers_;
        if (type_ == GenType::NOISY) noisyTargets_ = pos_.pieces(them_);

        generatePawnMoves(targets);
        generatePieceMoves<KNIGHT>(targets);
        generatePieceMoves<BISHOP>(targets);
        generatePieceMoves<ROOK>(targets);
        generatePieceMoves<QUEEN>(targets);
        if (!checkers_ && type_ == GenType::ALL) generateCastling();
    }

private:
    void computePins() {
        pinned_ = 0;
        Bitboard snipers = (attacks::rook(ksq_, 0) & pos_.pieces(them_, ROOK)) |
                           (attacks::rook(ksq_, 0) & pos_.pieces(them_, QUEEN)) |
                           (attacks::bishop(ksq_, 0) & pos_.pieces(them_, BISHOP)) |
                           (attacks::bishop(ksq_, 0) & pos_.pieces(them_, QUEEN));
        while (snipers) {
            Square s = popLsb(snipers);
            Bitboard blockers = attacks::between[ksq_][s] & occupied_;
            if (blockers && !moreThanOne(blockers) && (blockers & pos_.pieces(us_))) pinned_ |= blockers;
        }
    }

    // Filtra destinos de una pieza clavada a la línea rey-clavador
    Bitboard pinMask(Square from) const {
        return (pinned_ & squareBB(from)) ? attacks::line[ksq_][from] : ~0ULL;
    }

    void addMoves(Square from, Bitboard to) {
        if (type_ == GenType::NOISY) to &= noisyTargets_;
        while (to) {
            Square t = popLsb(to);
            list_.push(Move(from, t, pos_.pieceOn(t) != NO_PIECE ? Move::CAPTURE : Move::QUIET));
        }
    }

    void addPromotions(Square from, Square to, bool capture) {
        const int base = capture ? Move::PROMO_CAPTURE_N : Move::PROMO_N;
        list_.push(Move(from, to, base + 3));  // dama primero: mejor ordenación
        if (type_ == GenType::NOISY && !capture) return;
        list_.push(Move(from, to, base + 0));
        list_.push(Move(from, to, base + 1));
        list_.push(Move(from, to, base + 2));
    }

    void generateKingMoves() {
        // Quitar el rey del tablero para que no "tape" el rayo de un atacante deslizante
        const Bitboard occ = occupied_ & ~squareBB(ksq_);
        Bitboard moves = attacks::kingAttacks[ksq_] & ~pos_.pieces(us_);
        while (moves) {
            Square t = popLsb(moves);
            if (pos_.attackersTo(t, occ) & pos_.pieces(them_)) continue;
            const bool capture = pos_.pieceOn(t) != NO_PIECE;
            if (type_ == GenType::NOISY && !capture) continue;
            list_.push(Move(ksq_, t, capture ? Move::CAPTURE : Move::QUIET));
        }
    }

    template <PieceType PT>
    void generatePieceMoves(Bitboard targets) {
        Bitboard bb = pos_.pieces(us_, PT);
        while (bb) {
            Square from = popLsb(bb);
            Bitboard att;
            if constexpr (PT == KNIGHT) att = attacks::knightAttacks[from];
            else if constexpr (PT == BISHOP) att = attacks::bishop(from, occupied_);
            else if constexpr (PT == ROOK) att = attacks::rook(from, occupied_);
            else att = attacks::queen(from, occupied_);
            addMoves(from, att & targets & pinMask(from));
        }
    }

    void generatePawnMoves(Bitboard targets) {
        const int up = us_ == WHITE ? 8 : -8;
        const Bitboard promoRank = us_ == WHITE ? RANK_8 : RANK_1;
        const Bitboard thirdRank = us_ == WHITE ? rankBB(2) : rankBB(5);
        const Bitboard empty = ~occupied_;
        const Bitboard enemies = pos_.pieces(them_);

        Bitboard pawns = pos_.pieces(us_, PAWN);
        while (pawns) {
            const Square from = popLsb(pawns);
            const Bitboard allowed = targets & pinMask(from);

            // Avances
            Bitboard single = squareBB(from + up) & empty;
            Bitboard dbl = 0;
            if (single & thirdRank) dbl = squareBB(from + 2 * up) & empty;

            if (Bitboard s = single & allowed) {
                Square to = lsb(s);
                if (s & promoRank) addPromotions(from, to, false);
                else if (type_ == GenType::ALL) list_.push(Move(from, to, Move::QUIET));
            }
            if ((dbl & allowed) && type_ == GenType::ALL) list_.push(Move(from, from + 2 * up, Move::DOUBLE_PUSH));

            // Capturas
            Bitboard caps = attacks::pawnAttacks[us_][from] & enemies & allowed;
            while (caps) {
                Square to = popLsb(caps);
                if (squareBB(to) & promoRank) addPromotions(from, to, true);
                else list_.push(Move(from, to, Move::CAPTURE));
            }

            // Al paso: se valida simulando la ocupación resultante (cubre la clavada horizontal)
            const Square ep = pos_.enPassant();
            if (ep != NO_SQUARE && (attacks::pawnAttacks[us_][from] & squareBB(ep))) {
                const Square capSq = Square(ep - up);
                const Bitboard occ = (occupied_ ^ squareBB(from) ^ squareBB(capSq)) | squareBB(ep);
                const Bitboard sliders =
                    (attacks::bishop(ksq_, occ) & pos_.pieces(BISHOP, QUEEN)) |
                    (attacks::rook(ksq_, occ) & pos_.pieces(ROOK, QUEEN));
                const bool resolvesCheck = !checkers_ || (checkers_ & squareBB(capSq)) ||
                                           (targets & squareBB(ep));
                if (!(sliders & pos_.pieces(them_)) && resolvesCheck)
                    list_.push(Move(from, ep, Move::EN_PASSANT));
            }
        }
    }

    void generateCastling() {
        const int rights = pos_.castlingRights();
        tryCastle(rights, us_ == WHITE ? WHITE_OO : BLACK_OO, true);
        tryCastle(rights, us_ == WHITE ? WHITE_OOO : BLACK_OOO, false);
    }

    // Enroque generalizado (vale para Chess960): las casillas que recorren rey y torre deben estar
    // libres salvo por ellos dos, y ninguna casilla del camino del rey puede estar atacada.
    void tryCastle(int rights, int right, bool kingSide) {
        if (!(rights & right)) return;
        const Square rsq = pos_.castlingRookSquare(right);
        const Square kto = relativeSquare(us_, kingSide ? G1 : C1);
        const Square rto = relativeSquare(us_, kingSide ? F1 : D1);
        const Bitboard occ = occupied_ ^ squareBB(ksq_) ^ squareBB(rsq);
        const Bitboard kingPath = rankSpan(ksq_, kto);
        if (occ & (kingPath | rankSpan(rsq, rto))) return;
        // Sin rey ni torre en la ocupación: así se detecta también la torre que tapaba un jaque
        for (Bitboard b = kingPath; b; b &= b - 1)
            if (pos_.attackersTo(lsb(b), occ) & pos_.pieces(them_)) return;
        list_.push(Move(ksq_, kto, kingSide ? Move::KING_CASTLE : Move::QUEEN_CASTLE));
    }

    // Casillas de la misma fila entre a y b, ambas incluidas
    static Bitboard rankSpan(Square a, Square b) {
        const int lo = std::min<int>(a, b), hi = std::max<int>(a, b);
        return ((~0ULL >> (63 - hi)) >> lo) << lo;
    }

    const Position& pos_;
    MoveList& list_;
    GenType type_;
    Color us_, them_;
    Square ksq_;
    Bitboard occupied_, checkers_, pinned_;
    Bitboard noisyTargets_ = ~0ULL;
};

}  // namespace

void generateLegal(const Position& pos, MoveList& list, GenType type) {
    list.clear();
    Generator(pos, list, type).run();
}

uint64_t perft(Position& pos, int depth) {
    MoveList moves;
    generateLegal(pos, moves);
    if (depth <= 1) return depth == 1 ? moves.size() : 1;

    uint64_t nodes = 0;
    for (Move m : moves) {
        pos.makeMove(m);
        nodes += perft(pos, depth - 1);
        pos.unmakeMove(m);
    }
    return nodes;
}

}  // namespace chess
