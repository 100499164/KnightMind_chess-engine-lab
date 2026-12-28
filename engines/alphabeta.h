#pragma once

#include "engines/engine.h"
#include "engines/tt.h"

namespace chess {

// Búsqueda alfa-beta moderna (negamax PVS) con evaluación intercambiable.
// Las subclases solo redefinen evaluate() y los ganchos de make/unmake si los necesitan
// (p. ej. el motor NNUE para actualizar su acumulador incremental).
class AlphaBetaEngine : public Engine {
public:
    AlphaBetaEngine();

    std::string id() const override { return "alphabeta"; }
    std::string name() const override { return "Alpha-Beta"; }
    std::string description() const override {
        return "Negamax con poda alfa-beta, profundización iterativa, quiescencia, tabla de "
               "transposición, null move, LMR y ordenación por killers e historial.";
    }

    Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) override;
    void newGame() override;

protected:
    virtual int evaluate(const Position& pos);
    virtual void onSearchStart(const Position&) {}
    virtual void onMake(const Position&, Move) {}   // llamado antes de pos.makeMove
    virtual void onUnmake() {}                       // llamado después de pos.unmakeMove

private:
    int negamax(Position& pos, int alpha, int beta, int depth, int ply, bool cutNode);
    int quiescence(Position& pos, int alpha, int beta, int ply);
    void make(Position& pos, Move m);
    void unmake(Position& pos, Move m);
    void scoreMoves(const Position& pos, const MoveList& moves, int* scores, Move ttMove, int ply) const;
    void updateQuietStats(const Position& pos, Move best, const Move* quiets, int quietCount, int depth, int ply);
    bool checkAbort();

    TranspositionTable tt_;
    SearchClock clock_;
    uint64_t nodes_ = 0;
    int seldepth_ = 0;
    bool aborted_ = false;
    std::vector<Move> excluded_;  // jugadas de la raíz excluidas en la búsqueda actual

    Move killers_[kMaxPly][2];
    int history_[2][64][64];
    Move pv_[kMaxPly][kMaxPly];
    int pvLength_[kMaxPly];
    int staticEvals_[kMaxPly];
    bool nullMove_[kMaxPly];
    int lmrTable_[64][64];
};

}  // namespace chess
