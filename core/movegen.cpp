#include "movegen.h"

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
        const int oo = us_ == WHITE ? WHITE_OO : BLACK_OO;
        const int ooo = us_ == WHITE ? WHITE_OOO : BLACK_OOO;

        auto safe = [&](Square s) { return !pos_.isAttacked(s, them_); };

        if (rights & oo) {
            const Square f = relativeSquare(us_, F1), g = relativeSquare(us_, G1);
            if (!(occupied_ & (squareBB(f) | squareBB(g))) && safe(f) && safe(g))
                list_.push(Move(ksq_, g, Move::KING_CASTLE));
        }
        if (rights & ooo) {
            const Square d = relativeSquare(us_, D1), c = relativeSquare(us_, C1), b = relativeSquare(us_, B1);
            if (!(occupied_ & (squareBB(d) | squareBB(c) | squareBB(b))) && safe(d) && safe(c))
                list_.push(Move(ksq_, c, Move::QUEEN_CASTLE));
        }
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
