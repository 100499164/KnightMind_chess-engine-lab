#include "engines/evolved.h"

#include <sstream>

#include "engines/eval_classic.h"

extern const uint8_t kDefaultEvolved[];
extern const std::size_t kDefaultEvolvedSize;

namespace chess::evolved {

// Rangos amplios: el algoritmo genético parte de valores al azar dentro de ellos
const ParamInfo kParams[kNumParams] = {
    {"pawn_mg", 20, 300},       {"pawn_eg", 20, 300},       {"knight_mg", 50, 900},     {"knight_eg", 50, 900},
    {"bishop_mg", 50, 900},     {"bishop_eg", 50, 900},     {"rook_mg", 100, 1400},     {"rook_eg", 100, 1400},
    {"queen_mg", 200, 2400},    {"queen_eg", 200, 2400},    {"pst_pawn_mg", 0, 250},    {"pst_pawn_eg", 0, 250},
    {"pst_knight_mg", 0, 250},  {"pst_knight_eg", 0, 250},  {"pst_bishop_mg", 0, 250},  {"pst_bishop_eg", 0, 250},
    {"pst_rook_mg", 0, 250},    {"pst_rook_eg", 0, 250},    {"pst_queen_mg", 0, 250},   {"pst_queen_eg", 0, 250},
    {"pst_king_mg", 0, 250},    {"pst_king_eg", 0, 250},    {"bishop_pair_mg", 0, 120}, {"bishop_pair_eg", 0, 120},
    {"doubled_mg", -80, 20},    {"doubled_eg", -80, 20},    {"isolated_mg", -80, 20},   {"isolated_eg", -80, 20},
    {"passed_mg", 0, 150},      {"passed_eg", 0, 250},      {"rook_open_mg", 0, 100},   {"rook_open_eg", 0, 100},
    {"rook_semi_mg", 0, 60},    {"rook_semi_eg", 0, 60},    {"mob_knight_mg", 0, 20},   {"mob_knight_eg", 0, 20},
    {"mob_bishop_mg", 0, 20},   {"mob_bishop_eg", 0, 20},   {"mob_rook_mg", 0, 20},     {"mob_rook_eg", 0, 20},
    {"mob_queen_mg", 0, 15},    {"mob_queen_eg", 0, 15},    {"king_shield", 0, 50},     {"king_attack", 0, 40},
    {"tempo", 0, 50},
};

namespace {

constexpr int kPhaseWeight[6] = {0, 1, 1, 2, 4, 0};

Bitboard pawnAttacksOf(Bitboard pawns, Color c) {
    return c == WHITE ? ((pawns & ~fileBB(0)) << 7) | ((pawns & ~fileBB(7)) << 9)
                      : ((pawns & ~fileBB(0)) >> 9) | ((pawns & ~fileBB(7)) >> 7);
}

// Casillas por delante de un peón en su columna y las vecinas (para saber si es pasado)
Bitboard passedMask(Color c, int sq) {
    const int f = fileOf(sq), r = rankOf(sq);
    Bitboard files = fileBB(f) | (f > 0 ? fileBB(f - 1) : 0) | (f < 7 ? fileBB(f + 1) : 0);
    Bitboard ahead = 0;
    if (c == WHITE)
        for (int rr = r + 1; rr < 8; ++rr) ahead |= rankBB(rr);
    else
        for (int rr = r - 1; rr >= 0; --rr) ahead |= rankBB(rr);
    return files & ahead;
}

// Suma una aportación al total y, si se pide el desglose, a su término
struct Acc {
    int& mg;
    int& eg;
    int* termMg;
    int* termEg;
    void add(Term t, int m, int e) {
        mg += m;
        eg += e;
        if (termMg) {
            termMg[t] += m;
            termEg[t] += e;
        }
    }
};

void evalSide(const Position& pos, const Genome& g, Color us, int& mg, int& eg, int& phase, int* termMg = nullptr,
              int* termEg = nullptr) {
    Acc acc{mg, eg, termMg, termEg};
    const Color them = ~us;
    const Bitboard occ = pos.pieces();
    const Bitboard own = pos.pieces(us);
    const Bitboard ourPawns = pos.pieces(us, PAWN), theirPawns = pos.pieces(them, PAWN);
    const Bitboard safe = ~own & ~pawnAttacksOf(theirPawns, them);
    const Bitboard kingZone = attacks::kingAttacks[pos.kingSquare(them)];
    int kingAttack = 0;

    for (int pt = PAWN; pt <= KING; ++pt) {
        Bitboard b = pos.pieces(us, PieceType(pt));
        while (b) {
            const Square sq = popLsb(b);
            const int idx = us == WHITE ? sq ^ 56 : sq;
            phase += kPhaseWeight[pt];
            if (pt != KING) acc.add(T_MATERIAL, g[PAWN_MG + 2 * pt], g[PAWN_EG + 2 * pt]);
            acc.add(T_PST, g[PST_PAWN_MG + 2 * pt] * eval::pstShape(PieceType(pt), idx, false) / 100,
                    g[PST_PAWN_EG + 2 * pt] * eval::pstShape(PieceType(pt), idx, true) / 100);

            Bitboard att = 0;
            switch (pt) {
                case PAWN:
                    if (!(passedMask(us, sq) & theirPawns)) {
                        const int rel = us == WHITE ? rankOf(sq) : 7 - rankOf(sq);  // 1..6
                        acc.add(T_PAWNS, g[PASSED_MG] * rel * rel / 36, g[PASSED_EG] * rel * rel / 36);
                    }
                    break;
                case KNIGHT: att = attacks::knightAttacks[sq]; break;
                case BISHOP: att = attacks::bishop(sq, occ); break;
                case ROOK:
                    att = attacks::rook(sq, occ);
                    if (!(fileBB(fileOf(sq)) & ourPawns)) {
                        const bool open = !(fileBB(fileOf(sq)) & theirPawns);
                        acc.add(T_ROOKS, open ? g[ROOK_OPEN_MG] : g[ROOK_SEMI_MG], open ? g[ROOK_OPEN_EG] : g[ROOK_SEMI_EG]);
                    }
                    break;
                case QUEEN: att = attacks::queen(sq, occ); break;
                default: break;
            }
            if (pt >= KNIGHT && pt <= QUEEN) {
                const int mob = popcount(att & safe);
                acc.add(T_MOBILITY, g[MOB_KNIGHT_MG + 2 * (pt - KNIGHT)] * mob, g[MOB_KNIGHT_EG + 2 * (pt - KNIGHT)] * mob);
                kingAttack += popcount(att & kingZone);
            }
        }
    }

    if (popcount(pos.pieces(us, BISHOP)) >= 2) acc.add(T_BISHOP_PAIR, g[BISHOP_PAIR_MG], g[BISHOP_PAIR_EG]);
    for (int f = 0; f < 8; ++f) {
        const int count = popcount(ourPawns & fileBB(f));
        if (!count) continue;
        if (count > 1) acc.add(T_PAWNS, g[DOUBLED_MG] * (count - 1), g[DOUBLED_EG] * (count - 1));
        const Bitboard neighbours = (f > 0 ? fileBB(f - 1) : 0) | (f < 7 ? fileBB(f + 1) : 0);
        if (!(ourPawns & neighbours)) acc.add(T_PAWNS, g[ISOLATED_MG] * count, g[ISOLATED_EG] * count);
    }
    // Escudo de peones: peones propios en las tres casillas delante del rey
    const Square ksq = pos.kingSquare(us);
    const int kr = rankOf(ksq);
    const Bitboard ahead = us == WHITE ? (kr < 7 ? ~0ULL << (8 * (kr + 1)) : 0) : (kr > 0 ? ~0ULL >> (8 * (8 - kr)) : 0);
    const Bitboard front = attacks::kingAttacks[ksq] & ahead;
    acc.add(T_KING, g[KING_SHIELD] * popcount(front & ourPawns), 0);
    acc.add(T_KING, g[KING_ATTACK] * kingAttack, 0);
}

}  // namespace

int evaluate(const Position& pos, const Genome& g) {
    int mg[2] = {0, 0}, eg[2] = {0, 0}, phase = 0;
    evalSide(pos, g, WHITE, mg[WHITE], eg[WHITE], phase);
    evalSide(pos, g, BLACK, mg[BLACK], eg[BLACK], phase);
    const Color us = pos.sideToMove();
    const int mgScore = mg[us] - mg[~us] + g[TEMPO];
    const int egScore = eg[us] - eg[~us];
    const int p = phase > kMaxPhase ? kMaxPhase : phase;
    return (mgScore * p + egScore * (kMaxPhase - p)) / kMaxPhase;
}

void evaluateTerms(const Position& pos, const Genome& g, Terms& out) {
    out = Terms{};
    int mg[2] = {0, 0}, eg[2] = {0, 0}, phase = 0;
    for (Color c : {WHITE, BLACK}) evalSide(pos, g, c, mg[c], eg[c], phase, out.mg[c], out.eg[c]);
    out.mg[pos.sideToMove()][T_TEMPO] += g[TEMPO];
    out.phase = phase > kMaxPhase ? kMaxPhase : phase;
}

std::string serialize(const Genome& g) {
    std::ostringstream out;
    for (int i = 0; i < kNumParams; ++i) out << kParams[i].name << ' ' << g[i] << '\n';
    return out.str();
}

bool parse(const std::string& text, Genome& g) {
    std::istringstream in(text);
    std::string name;
    int value = 0, found = 0;
    while (in >> name >> value) {
        for (int i = 0; i < kNumParams; ++i)
            if (name == kParams[i].name) {
                g[i] = value;
                ++found;
            }
    }
    return found == kNumParams;
}

const Genome& defaultGenome() {
    static const Genome genome = [] {
        Genome g{};
        // Si el fichero embebido no es válido, valores neutros (en el centro de cada rango)
        for (int i = 0; i < kNumParams; ++i) g[i] = (kParams[i].lo + kParams[i].hi) / 2;
        parse(std::string(reinterpret_cast<const char*>(kDefaultEvolved), kDefaultEvolvedSize), g);
        return g;
    }();
    return genome;
}

}  // namespace chess::evolved
