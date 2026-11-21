#include "engines/nnue_engine.h"

#include "engines/eval_classic.h"

namespace chess {

NnueEngine::NnueEngine(const nnue::Network* net) : net_(net), stack_(kMaxPly + 16) {}

int NnueEngine::evaluate(const Position& pos) {
    if (!net_) return eval::evaluate(pos);  // sin red válida: evaluación clásica
    return nnue::evaluate(*net_, stack_[top_], pos.sideToMove());
}

void NnueEngine::onSearchStart(const Position& pos) {
    top_ = 0;
    if (net_) nnue::refresh(*net_, pos, stack_[0]);
}

// Se llama ANTES de pos.makeMove(m): la posición aún es la de origen
void NnueEngine::onMake(const Position& pos, Move m) {
    stack_[top_ + 1] = stack_[top_];
    ++top_;
    if (!net_ || !m) return;  // null move: el acumulador no cambia

    nnue::Accumulator& acc = stack_[top_];
    const Color us = pos.sideToMove();
    const Square from = m.from(), to = m.to();
    const Piece piece = pos.pieceOn(from);

    if (m.isCastle()) {
        const bool kingSide = m.flag() == Move::KING_CASTLE;
        nnue::movePiece(*net_, acc, piece, from, to);
        const int right = us == WHITE ? (kingSide ? WHITE_OO : WHITE_OOO) : (kingSide ? BLACK_OO : BLACK_OOO);
        nnue::movePiece(*net_, acc, makePiece(us, ROOK), pos.castlingRookSquare(right),
                        relativeSquare(us, kingSide ? F1 : D1));
        return;
    }
    if (m.isCapture()) {
        const Square capSq = m.isEnPassant() ? Square(to + (us == WHITE ? -8 : 8)) : to;
        nnue::removePiece(*net_, acc, pos.pieceOn(capSq), capSq);
    }
    if (m.isPromotion()) {
        nnue::removePiece(*net_, acc, piece, from);
        nnue::addPiece(*net_, acc, makePiece(us, m.promotionType()), to);
    } else {
        nnue::movePiece(*net_, acc, piece, from, to);
    }
}

void NnueEngine::onUnmake() { --top_; }

}  // namespace chess
