#include "engines/alphabeta.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include "core/movegen.h"
#include "engines/eval_classic.h"

namespace chess {

namespace {

constexpr int kTTMoveScore = 1 << 30;
constexpr int kCaptureScore = 1 << 24;
constexpr int kKillerScore1 = 1 << 22;
constexpr int kKillerScore2 = kKillerScore1 - 1;
constexpr int kHistoryMax = 16384;
constexpr int kDefaultMovetimeMs = 1000;

// Selecciona la mejor jugada restante y la coloca en la posición i (ordenación perezosa)
void pickNext(MoveList& moves, int* scores, std::size_t i) {
    std::size_t best = i;
    for (std::size_t j = i + 1; j < moves.size(); ++j)
        if (scores[j] > scores[best]) best = j;
    std::swap(moves[i], moves[best]);
    std::swap(scores[i], scores[best]);
}

bool isQuiet(Move m) { return !m.isCapture() && !m.isPromotion(); }

}  // namespace

AlphaBetaEngine::AlphaBetaEngine() : tt_(16) {
    for (int d = 0; d < 64; ++d)
        for (int m = 0; m < 64; ++m)
            lmrTable_[d][m] = (d == 0 || m == 0) ? 0 : int(0.75 + std::log(d) * std::log(m) / 2.25);
    newGame();
}

void AlphaBetaEngine::newGame() {
    tt_.clear();
    std::memset(history_, 0, sizeof(history_));
    for (auto& k : killers_) k[0] = k[1] = Move::none();
}

int AlphaBetaEngine::evaluate(const Position& pos) { return eval::evaluate(pos); }

bool AlphaBetaEngine::checkAbort() {
    if (aborted_) return true;
    if ((nodes_ & 2047) == 0 && (clock_.outOfTime() || stopRequested_)) aborted_ = true;
    if (clock_.outOfNodes(nodes_)) aborted_ = true;
    return aborted_;
}

void AlphaBetaEngine::make(Position& pos, Move m) {
    onMake(pos, m);
    pos.makeMove(m);
    ++nodes_;
}

void AlphaBetaEngine::unmake(Position& pos, Move m) {
    pos.unmakeMove(m);
    onUnmake();
}

void AlphaBetaEngine::scoreMoves(const Position& pos, const MoveList& moves, int* scores, Move ttMove,
                                 int ply) const {
    const Color us = pos.sideToMove();
    for (std::size_t i = 0; i < moves.size(); ++i) {
        const Move m = moves[i];
        if (m == ttMove) {
            scores[i] = kTTMoveScore;
        } else if (m.isCapture() || m.isPromotion()) {
            // MVV-LVA: víctima más valiosa primero, atacante menos valioso primero
            const PieceType victim = m.isEnPassant() ? PAWN : typeOf(pos.pieceOn(m.to()));
            const PieceType attacker = typeOf(pos.pieceOn(m.from()));
            int s = kCaptureScore + (m.isCapture() ? eval::kPieceValue[victim] * 10 : 0) -
                    eval::kPieceValue[attacker];
            if (m.isPromotion()) s += eval::kPieceValue[m.promotionType()] * 10;
            scores[i] = s;
        } else if (ply < kMaxPly && m == killers_[ply][0]) {
            scores[i] = kKillerScore1;
        } else if (ply < kMaxPly && m == killers_[ply][1]) {
            scores[i] = kKillerScore2;
        } else {
            scores[i] = history_[us][m.from()][m.to()];
        }
    }
}

void AlphaBetaEngine::updateQuietStats(const Position& pos, Move best, const Move* quiets, int quietCount,
                                       int depth, int ply) {
    if (killers_[ply][0] != best) {
        killers_[ply][1] = killers_[ply][0];
        killers_[ply][0] = best;
    }
    const Color us = pos.sideToMove();
    const int bonus = std::min(depth * depth * 8, 1600);
    // Historial con "gravedad": se acerca a ±kHistoryMax sin desbordarse
    auto update = [&](Move m, int delta) {
        int& h = history_[us][m.from()][m.to()];
        h += delta - h * std::abs(delta) / kHistoryMax;
    };
    update(best, bonus);
    for (int i = 0; i < quietCount; ++i)
        if (quiets[i] != best) update(quiets[i], -bonus);
}

int AlphaBetaEngine::quiescence(Position& pos, int alpha, int beta, int ply) {
    pvLength_[ply] = ply;
    if (checkAbort()) return 0;
    seldepth_ = std::max(seldepth_, ply);
    if (ply >= kMaxPly - 1) return evaluate(pos);

    const bool inCheck = pos.inCheck();
    int bestScore = -kInfinity;
    int standPat = 0;

    if (!inCheck) {
        standPat = evaluate(pos);
        if (standPat >= beta) return standPat;
        alpha = std::max(alpha, standPat);
        bestScore = standPat;
    }

    MoveList moves;
    generateLegal(pos, moves, inCheck ? GenType::ALL : GenType::NOISY);
    if (moves.empty() && inCheck) return -kMateScore + ply;

    int scores[MoveList::kMaxMoves];
    scoreMoves(pos, moves, scores, Move::none(), kMaxPly);

    for (std::size_t i = 0; i < moves.size(); ++i) {
        pickNext(moves, scores, i);
        const Move m = moves[i];

        // Poda delta: ni ganando la pieza capturada (más margen) se llega a alfa
        if (!inCheck && !m.isPromotion()) {
            const PieceType victim = m.isEnPassant() ? PAWN : typeOf(pos.pieceOn(m.to()));
            if (standPat + eval::kPieceValue[victim] + 200 <= alpha) continue;
        }

        make(pos, m);
        const int score = -quiescence(pos, -beta, -alpha, ply + 1);
        unmake(pos, m);
        if (aborted_) return 0;

        if (score > bestScore) {
            bestScore = score;
            if (score > alpha) {
                alpha = score;
                if (alpha >= beta) break;
            }
        }
    }
    return bestScore;
}

int AlphaBetaEngine::negamax(Position& pos, int alpha, int beta, int depth, int ply, bool cutNode) {
    pvLength_[ply] = ply;
    const bool pvNode = beta - alpha > 1;
    const bool rootNode = ply == 0;
    const bool inCheck = pos.inCheck();

    if (inCheck && depth < kMaxPly / 2) ++depth;  // extensión por jaque
    if (depth <= 0) return quiescence(pos, alpha, beta, ply);
    if (checkAbort()) return 0;
    seldepth_ = std::max(seldepth_, ply);

    if (!rootNode) {
        if (pos.isRepetition(1) || pos.isFiftyMoveDraw() || pos.hasInsufficientMaterial()) return 0;
        if (ply >= kMaxPly - 1) return inCheck ? 0 : evaluate(pos);
        // Poda por distancia de mate: no buscar mates más largos que uno ya encontrado
        alpha = std::max(alpha, -kMateScore + ply);
        beta = std::min(beta, kMateScore - ply - 1);
        if (alpha >= beta) return alpha;
    }

    // --- Tabla de transposición
    const uint64_t key = pos.hash();
    const TTEntry* tte = tt_.probe(key);
    const Move ttMove = tte ? Move::fromRaw(tte->move) : Move::none();
    if (tte && !pvNode && tte->depth >= depth) {
        const int ttScore = TranspositionTable::scoreFromTT(tte->score, ply);
        if (tte->bound == Bound::EXACT || (tte->bound == Bound::LOWER && ttScore >= beta) ||
            (tte->bound == Bound::UPPER && ttScore <= alpha))
            return ttScore;
    }

    // --- Evaluación estática y podas antes de generar jugadas
    int staticEval = -kInfinity;
    if (!inCheck) staticEval = tte ? tte->staticEval : evaluate(pos);
    staticEvals_[ply] = staticEval;
    const bool improving = !inCheck && ply >= 2 && staticEval > staticEvals_[ply - 2];
    nullMove_[ply] = false;

    if (!pvNode && !inCheck) {
        // Reverse futility pruning: muy por encima de beta a poca profundidad
        if (depth <= 6 && staticEval - 80 * (depth - improving) >= beta && std::abs(beta) < kMateBound)
            return staticEval;

        // Null move pruning: si pasando el turno seguimos por encima de beta, cortamos
        const Color us = pos.sideToMove();
        const bool hasPieces = pos.pieces(us) & ~pos.pieces(us, PAWN) & ~pos.pieces(us, KING);
        if (depth >= 3 && staticEval >= beta && hasPieces && !(ply > 0 && nullMove_[ply - 1])) {
            const int r = 3 + depth / 4 + std::min((staticEval - beta) / 200, 3);
            nullMove_[ply] = true;
            pos.makeNullMove();
            ++nodes_;
            onMake(pos, Move::none());
            const int score = -negamax(pos, -beta, -beta + 1, depth - 1 - r, ply + 1, !cutNode);
            onUnmake();
            pos.unmakeNullMove();
            nullMove_[ply] = false;
            if (aborted_) return 0;
            if (score >= beta) return score > kMateBound ? beta : score;
        }
    }

    // --- Recorrido de jugadas
    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) return inCheck ? -kMateScore + ply : 0;

    int scores[MoveList::kMaxMoves];
    scoreMoves(pos, moves, scores, ttMove, ply);

    Move quiets[MoveList::kMaxMoves];
    int quietCount = 0;
    int bestScore = -kInfinity;
    Move bestMove = Move::none();
    const int originalAlpha = alpha;
    int moveCount = 0;

    for (std::size_t i = 0; i < moves.size(); ++i) {
        pickNext(moves, scores, i);
        const Move m = moves[i];
        const bool quiet = isQuiet(m);
        if (rootNode && !excluded_.empty() && std::find(excluded_.begin(), excluded_.end(), m) != excluded_.end())
            continue;

        // Podas de jugadas tranquilas tardías a poca profundidad
        if (!rootNode && !inCheck && quiet && bestScore > -kMateBound) {
            if (!pvNode && depth <= 4 && moveCount >= 4 + depth * depth * (improving ? 2 : 1)) continue;
            if (!pvNode && depth <= 5 && staticEval + 120 + 90 * depth <= alpha) continue;
        }

        ++moveCount;
        make(pos, m);
        const bool givesCheck = pos.inCheck();
        const int newDepth = depth - 1;
        int score;

        if (moveCount == 1) {
            score = -negamax(pos, -beta, -alpha, newDepth, ply + 1, false);
        } else {
            // Late move reductions: las jugadas tardías se buscan menos profundo
            int r = 0;
            if (depth >= 3 && quiet && !givesCheck) {
                r = lmrTable_[std::min(depth, 63)][std::min(moveCount, 63)];
                r += !improving + cutNode - pvNode;
                r -= std::clamp(history_[~pos.sideToMove()][m.from()][m.to()] / 6000, -2, 2);
                r = std::clamp(r, 0, newDepth - 1);
            }
            score = -negamax(pos, -alpha - 1, -alpha, newDepth - r, ply + 1, true);
            if (score > alpha && r > 0) score = -negamax(pos, -alpha - 1, -alpha, newDepth, ply + 1, !cutNode);
            if (score > alpha && score < beta) score = -negamax(pos, -beta, -alpha, newDepth, ply + 1, false);
        }
        unmake(pos, m);
        if (aborted_) return 0;

        if (score > bestScore) {
            bestScore = score;
            if (score > alpha) {
                bestMove = m;
                alpha = score;
                // Actualizar la variante principal
                pv_[ply][ply] = m;
                for (int j = ply + 1; j < pvLength_[ply + 1]; ++j) pv_[ply][j] = pv_[ply + 1][j];
                pvLength_[ply] = pvLength_[ply + 1];
                if (alpha >= beta) {
                    if (quiet) updateQuietStats(pos, m, quiets, quietCount, depth, ply);
                    break;
                }
            }
        }
        if (quiet) quiets[quietCount++] = m;
    }

    // Sin jugadas buscadas (todas excluidas) no hay nada que devolver ni que guardar
    if (moveCount == 0) return alpha;
    const Bound bound = bestScore >= beta ? Bound::LOWER : bestScore > originalAlpha ? Bound::EXACT : Bound::UPPER;
    // Con jugadas excluidas la puntuación de la raíz no es la de la posición: no se guarda
    if (rootNode && !excluded_.empty()) return bestScore;
    tt_.store(key, bestMove, bestScore, staticEval == -kInfinity ? 0 : staticEval, depth, bound, ply);
    return bestScore;
}

Move AlphaBetaEngine::search(Position& pos, const SearchLimits& limitsIn, const InfoCallback& onInfo) {
    SearchLimits limits = limitsIn;
    if (!limits.depth && !limits.movetimeMs && !limits.nodes) limits.movetimeMs = kDefaultMovetimeMs;

    stopRequested_ = false;
    aborted_ = false;
    clock_.start(limits);
    nodes_ = 0;
    onSearchStart(pos);
    for (auto& k : killers_) k[0] = k[1] = Move::none();
    // El historial envejece entre búsquedas en vez de borrarse
    for (auto& side : history_)
        for (auto& from : side)
            for (int& h : from) h /= 2;

    excluded_ = limits.excluded;
    MoveList allMoves, rootMoves;
    generateLegal(pos, allMoves);
    for (const Move m : allMoves)
        if (std::find(excluded_.begin(), excluded_.end(), m) == excluded_.end()) rootMoves.push(m);
    if (rootMoves.empty()) return Move::none();

    Move bestMove = rootMoves[0];
    int score = 0;
    const int maxDepth = limits.depth > 0 ? std::min(limits.depth, kMaxPly - 1) : kMaxPly - 1;

    for (int depth = 1; depth <= maxDepth; ++depth) {
        seldepth_ = 0;
        // Ventanas de aspiración alrededor de la puntuación anterior
        int delta = depth >= 5 ? 25 : kInfinity;
        int alpha = std::max(score - delta, -kInfinity);
        int beta = std::min(score + delta, kInfinity);
        int result;
        while (true) {
            result = negamax(pos, alpha, beta, depth, 0, false);
            if (aborted_) break;
            if (result <= alpha) {
                beta = (alpha + beta) / 2;
                alpha = std::max(result - delta, -kInfinity);
            } else if (result >= beta) {
                beta = std::min(result + delta, kInfinity);
            } else {
                break;
            }
            delta += delta / 2;
            if (delta > 1000) {
                alpha = -kInfinity;
                beta = kInfinity;
            }
        }
        if (aborted_) {
            // Una iteración incompleta solo se aprovecha si ya encontró una jugada mejor
            if (pvLength_[0] > 0 && pv_[0][0] && depth > 1) bestMove = pv_[0][0];
            break;
        }

        score = result;
        bestMove = pv_[0][0];
        if (onInfo) {
            SearchInfo info;
            info.depth = depth;
            info.seldepth = seldepth_;
            info.score = score;
            info.nodes = nodes_;
            info.timeMs = clock_.elapsedMs();
            info.pv.assign(pv_[0], pv_[0] + pvLength_[0]);
            onInfo(info);
        }

        // Si ya hemos gastado más de la mitad del tiempo, la siguiente iteración no acabará
        if (limits.movetimeMs && clock_.elapsedMs() * 2 > limits.movetimeMs) break;
        if (rootMoves.size() == 1 && depth >= 4) break;
        if (isMateScore(score) && depth > 2 * mateInMoves(std::abs(score)) + 4) break;
    }
    return bestMove;
}

}  // namespace chess
