#include "position.h"

#include <algorithm>
#include <cctype>
#include <ostream>
#include <sstream>

#include "movegen.h"

namespace chess {

namespace zobrist {
uint64_t pieceSquare[12][64];
uint64_t castling[16];
uint64_t enPassantFile[8];
uint64_t sideToMove;

void init() {
    uint64_t s = 0x2545F4914F6CDD1DULL;
    auto next = [&s] {  // splitmix64
        uint64_t z = (s += 0x9E3779B97F4A7C15ULL);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        return z ^ (z >> 31);
    };
    for (auto& p : pieceSquare)
        for (auto& sq : p) sq = next();
    for (auto& c : castling) c = next();
    for (auto& f : enPassantFile) f = next();
    sideToMove = next();
}
}  // namespace zobrist

void initTables() {
    static bool done = false;
    if (done) return;
    done = true;
    attacks::init();
    zobrist::init();
}

namespace {

constexpr const char* kPieceChars = "PNBRQKpnbrqk";

// Máscara de derechos de enroque que se conservan al tocar cada casilla
int castlingMask[64];

struct CastlingMaskInit {
    CastlingMaskInit() {
        for (int& m : castlingMask) m = ALL_CASTLING;
        castlingMask[E1] &= ~(WHITE_OO | WHITE_OOO);
        castlingMask[H1] &= ~WHITE_OO;
        castlingMask[A1] &= ~WHITE_OOO;
        castlingMask[E8] &= ~(BLACK_OO | BLACK_OOO);
        castlingMask[H8] &= ~BLACK_OO;
        castlingMask[A8] &= ~BLACK_OOO;
    }
} castlingMaskInit;

}  // namespace

void Position::putPiece(Piece p, int sq) {
    board_[sq] = p;
    byType_[typeOf(p)] |= squareBB(sq);
    byColor_[colorOf(p)] |= squareBB(sq);
}

void Position::removePiece(int sq) {
    Piece p = board_[sq];
    byType_[typeOf(p)] &= ~squareBB(sq);
    byColor_[colorOf(p)] &= ~squareBB(sq);
    board_[sq] = NO_PIECE;
}

void Position::movePiece(int from, int to) {
    Piece p = board_[from];
    Bitboard fromTo = squareBB(from) | squareBB(to);
    byType_[typeOf(p)] ^= fromTo;
    byColor_[colorOf(p)] ^= fromTo;
    board_[from] = NO_PIECE;
    board_[to] = p;
}

bool Position::setFen(const std::string& fen) {
    initTables();

    std::istringstream ss(fen);
    std::string placement, side, castle, ep;
    int halfmove = 0, fullmove = 1;
    if (!(ss >> placement >> side)) return false;
    if (!(ss >> castle)) castle = "-";
    if (!(ss >> ep)) ep = "-";
    if (!(ss >> halfmove)) halfmove = 0;
    if (!(ss >> fullmove)) fullmove = 1;

    // Validar y colocar las piezas en un tablero temporal
    Piece board[64];
    for (Piece& p : board) p = NO_PIECE;
    int rank = 7, file = 0;
    for (char c : placement) {
        if (c == '/') {
            if (file != 8 || rank == 0) return false;
            --rank;
            file = 0;
        } else if (std::isdigit(static_cast<unsigned char>(c))) {
            file += c - '0';
            if (file > 8) return false;
        } else {
            const char* idx = std::char_traits<char>::find(kPieceChars, 12, c);
            if (!idx || file > 7) return false;
            board[makeSquare(file, rank)] = Piece(idx - kPieceChars);
            ++file;
        }
    }
    if (rank != 0 || file != 8) return false;
    if (side != "w" && side != "b") return false;

    int whiteKings = 0, blackKings = 0;
    for (Piece p : board) {
        whiteKings += p == W_KING;
        blackKings += p == B_KING;
    }
    if (whiteKings != 1 || blackKings != 1) return false;

    // Aplicar
    for (Piece& p : board_) p = NO_PIECE;
    for (Bitboard& b : byType_) b = 0;
    for (Bitboard& b : byColor_) b = 0;
    for (int sq = 0; sq < 64; ++sq)
        if (board[sq] != NO_PIECE) putPiece(board[sq], sq);

    side_ = side == "w" ? WHITE : BLACK;

    StateInfo s{};
    s.castling = 0;
    for (char c : castle) {
        if (c == 'K' && board_[E1] == W_KING && board_[H1] == W_ROOK) s.castling |= WHITE_OO;
        if (c == 'Q' && board_[E1] == W_KING && board_[A1] == W_ROOK) s.castling |= WHITE_OOO;
        if (c == 'k' && board_[E8] == B_KING && board_[H8] == B_ROOK) s.castling |= BLACK_OO;
        if (c == 'q' && board_[E8] == B_KING && board_[A8] == B_ROOK) s.castling |= BLACK_OOO;
    }

    s.enPassant = NO_SQUARE;
    if (ep != "-") {
        Square epSq = stringToSquare(ep);
        // Solo se guarda si de verdad hay un peón que pueda capturar (hash consistente)
        if (epSq != NO_SQUARE && (attacks::pawnAttacks[~side_][epSq] & pieces(side_, PAWN)))
            s.enPassant = epSq;
    }

    s.halfmoveClock = halfmove;
    s.captured = NO_PIECE;
    gamePly_ = 2 * (fullmove - 1) + (side_ == BLACK);

    s.hash = 0;
    for (int sq = 0; sq < 64; ++sq)
        if (board_[sq] != NO_PIECE) s.hash ^= zobrist::pieceSquare[board_[sq]][sq];
    s.hash ^= zobrist::castling[s.castling];
    if (s.enPassant != NO_SQUARE) s.hash ^= zobrist::enPassantFile[fileOf(s.enPassant)];
    if (side_ == BLACK) s.hash ^= zobrist::sideToMove;

    history_.clear();
    history_.push_back(s);
    st().checkers = attackersTo(kingSquare(side_), pieces()) & pieces(~side_);

    // El bando que no mueve no puede estar en jaque
    return !(attackersTo(kingSquare(~side_), pieces()) & pieces(side_));
}

std::string Position::fen() const {
    std::string out;
    for (int rank = 7; rank >= 0; --rank) {
        int empty = 0;
        for (int file = 0; file < 8; ++file) {
            Piece p = board_[makeSquare(file, rank)];
            if (p == NO_PIECE) {
                ++empty;
                continue;
            }
            if (empty) out += char('0' + empty);
            empty = 0;
            out += kPieceChars[p];
        }
        if (empty) out += char('0' + empty);
        if (rank) out += '/';
    }
    out += side_ == WHITE ? " w " : " b ";
    int c = st().castling;
    if (!c) out += '-';
    if (c & WHITE_OO) out += 'K';
    if (c & WHITE_OOO) out += 'Q';
    if (c & BLACK_OO) out += 'k';
    if (c & BLACK_OOO) out += 'q';
    out += ' ';
    out += st().enPassant == NO_SQUARE ? "-" : squareToString(st().enPassant);
    out += ' ' + std::to_string(st().halfmoveClock) + ' ' + std::to_string(fullmoveNumber());
    return out;
}

Bitboard Position::attackersTo(int sq, Bitboard occupied) const {
    return (attacks::pawnAttacks[BLACK][sq] & pieces(WHITE, PAWN)) |
           (attacks::pawnAttacks[WHITE][sq] & pieces(BLACK, PAWN)) |
           (attacks::knightAttacks[sq] & pieces(KNIGHT)) |
           (attacks::kingAttacks[sq] & pieces(KING)) |
           (attacks::bishop(sq, occupied) & pieces(BISHOP, QUEEN)) |
           (attacks::rook(sq, occupied) & pieces(ROOK, QUEEN));
}

bool Position::isAttacked(int sq, Color by) const {
    return attackersTo(sq, pieces()) & pieces(by);
}

void Position::makeMove(Move m) {
    const Color us = side_;
    const Color them = ~us;
    const Square from = m.from();
    const Square to = m.to();
    const Piece piece = board_[from];

    StateInfo next = st();
    next.halfmoveClock++;
    next.captured = NO_PIECE;
    uint64_t& h = next.hash;

    if (next.enPassant != NO_SQUARE) {
        h ^= zobrist::enPassantFile[fileOf(next.enPassant)];
        next.enPassant = NO_SQUARE;
    }

    if (m.isCastle()) {
        const bool kingSide = m.flag() == Move::KING_CASTLE;
        const Square rookFrom = relativeSquare(us, kingSide ? H1 : A1);
        const Square rookTo = relativeSquare(us, kingSide ? F1 : D1);
        const Piece rook = makePiece(us, ROOK);
        movePiece(from, to);
        movePiece(rookFrom, rookTo);
        h ^= zobrist::pieceSquare[piece][from] ^ zobrist::pieceSquare[piece][to];
        h ^= zobrist::pieceSquare[rook][rookFrom] ^ zobrist::pieceSquare[rook][rookTo];
    } else {
        if (m.isCapture()) {
            const Square capSq = m.isEnPassant() ? Square(to + (us == WHITE ? -8 : 8)) : to;
            next.captured = board_[capSq];
            removePiece(capSq);
            h ^= zobrist::pieceSquare[next.captured][capSq];
            next.halfmoveClock = 0;
        }

        movePiece(from, to);
        h ^= zobrist::pieceSquare[piece][from] ^ zobrist::pieceSquare[piece][to];

        if (typeOf(piece) == PAWN) {
            next.halfmoveClock = 0;
            if (m.flag() == Move::DOUBLE_PUSH) {
                const Square ep = Square(from + (us == WHITE ? 8 : -8));
                if (attacks::pawnAttacks[us][ep] & pieces(them, PAWN)) {
                    next.enPassant = ep;
                    h ^= zobrist::enPassantFile[fileOf(ep)];
                }
            } else if (m.isPromotion()) {
                const Piece promoted = makePiece(us, m.promotionType());
                removePiece(to);
                putPiece(promoted, to);
                h ^= zobrist::pieceSquare[piece][to] ^ zobrist::pieceSquare[promoted][to];
            }
        }
    }

    const int newCastling = next.castling & castlingMask[from] & castlingMask[to];
    if (newCastling != next.castling) {
        h ^= zobrist::castling[next.castling] ^ zobrist::castling[newCastling];
        next.castling = newCastling;
    }

    h ^= zobrist::sideToMove;
    side_ = them;
    ++gamePly_;
    next.checkers = attackersTo(kingSquare(them), pieces()) & pieces(us);
    history_.push_back(next);
}

void Position::unmakeMove(Move m) {
    const StateInfo undone = st();
    history_.pop_back();
    side_ = ~side_;
    --gamePly_;

    const Color us = side_;
    const Square from = m.from();
    const Square to = m.to();

    if (m.isCastle()) {
        const bool kingSide = m.flag() == Move::KING_CASTLE;
        movePiece(to, from);
        movePiece(relativeSquare(us, kingSide ? F1 : D1), relativeSquare(us, kingSide ? H1 : A1));
        return;
    }

    if (m.isPromotion()) {
        removePiece(to);
        putPiece(makePiece(us, PAWN), to);
    }
    movePiece(to, from);

    if (undone.captured != NO_PIECE) {
        const Square capSq = m.isEnPassant() ? Square(to + (us == WHITE ? -8 : 8)) : to;
        putPiece(undone.captured, capSq);
    }
}

void Position::makeNullMove() {
    StateInfo next = st();
    if (next.enPassant != NO_SQUARE) {
        next.hash ^= zobrist::enPassantFile[fileOf(next.enPassant)];
        next.enPassant = NO_SQUARE;
    }
    next.hash ^= zobrist::sideToMove;
    next.halfmoveClock++;
    next.captured = NO_PIECE;
    next.checkers = 0;  // nunca se hace null move estando en jaque
    side_ = ~side_;
    ++gamePly_;
    history_.push_back(next);
}

void Position::unmakeNullMove() {
    history_.pop_back();
    side_ = ~side_;
    --gamePly_;
}

bool Position::isRepetition(int times) const {
    const int n = int(history_.size());
    const int limit = std::min(st().halfmoveClock, n - 1);
    int count = 0;
    // Solo pueden repetirse posiciones con el mismo bando al turno: saltos de 2
    for (int i = 4; i <= limit; i += 2) {
        if (history_[n - 1 - i].hash == st().hash && ++count >= times) return true;
    }
    return false;
}

bool Position::hasInsufficientMaterial() const {
    if (pieces(PAWN) | pieces(ROOK) | pieces(QUEEN)) return false;
    const int minors = popcount(pieces(KNIGHT) | pieces(BISHOP));
    if (minors <= 1) return true;  // K vs K, K+menor vs K
    // Solo alfiles, todos en casillas del mismo color
    if (!pieces(KNIGHT)) {
        constexpr Bitboard kDark = 0xAA55AA55AA55AA55ULL;
        const Bitboard bishops = pieces(BISHOP);
        return !(bishops & kDark) || !(bishops & ~kDark);
    }
    return false;
}

Move Position::parseUci(const std::string& uci) const {
    MoveList moves;
    generateLegal(*this, moves);
    for (Move m : moves)
        if (m.toUci() == uci) return m;
    return Move::none();
}

std::string Position::toSan(Move m) const {
    if (m.isCastle()) {
        std::string san = m.flag() == Move::KING_CASTLE ? "O-O" : "O-O-O";
        Position copy = *this;
        copy.makeMove(m);
        if (copy.inCheck()) {
            MoveList replies;
            generateLegal(copy, replies);
            san += replies.empty() ? '#' : '+';
        }
        return san;
    }

    const Piece piece = board_[m.from()];
    const PieceType pt = typeOf(piece);
    std::string san;

    if (pt == PAWN) {
        if (m.isCapture()) san += char('a' + fileOf(m.from()));
    } else {
        san += "PNBRQK"[pt];
        // Desambiguación: otras piezas iguales que pueden ir a la misma casilla
        MoveList moves;
        generateLegal(*this, moves);
        bool ambiguous = false, sameFile = false, sameRank = false;
        for (Move o : moves) {
            if (o.to() == m.to() && o.from() != m.from() && board_[o.from()] == piece) {
                ambiguous = true;
                sameFile |= fileOf(o.from()) == fileOf(m.from());
                sameRank |= rankOf(o.from()) == rankOf(m.from());
            }
        }
        if (ambiguous) {
            if (!sameFile) san += char('a' + fileOf(m.from()));
            else if (!sameRank) san += char('1' + rankOf(m.from()));
            else san += squareToString(m.from());
        }
    }

    if (m.isCapture()) san += 'x';
    san += squareToString(m.to());
    if (m.isPromotion()) {
        san += '=';
        san += "PNBRQK"[m.promotionType()];
    }

    Position copy = *this;
    copy.makeMove(m);
    if (copy.inCheck()) {
        MoveList replies;
        generateLegal(copy, replies);
        san += replies.empty() ? '#' : '+';
    }
    return san;
}

std::ostream& operator<<(std::ostream& os, const Position& pos) {
    for (int rank = 7; rank >= 0; --rank) {
        os << (rank + 1) << "  ";
        for (int file = 0; file < 8; ++file) {
            Piece p = pos.pieceOn(makeSquare(file, rank));
            os << (p == NO_PIECE ? '.' : kPieceChars[p]) << ' ';
        }
        os << '\n';
    }
    os << "\n   a b c d e f g h\n\nFEN: " << pos.fen() << "\n";
    return os;
}

}  // namespace chess
