#include "eval_classic.h"

namespace chess::eval {

namespace {

// Tablas escritas tal como se ve el tablero desde las blancas: la primera fila es la 8ª.
// Para una pieza blanca en `sq` se consulta [sq ^ 56]; para una negra, [sq] (espejo vertical).
// clang-format off
constexpr int kPawnMg[64] = {
      0,   0,   0,   0,   0,   0,   0,   0,
     60,  70,  70,  80,  80,  70,  70,  60,
     15,  20,  30,  40,  40,  30,  20,  15,
      5,  10,  15,  28,  28,  15,  10,   5,
      0,   0,  10,  24,  24,   5,   0,  -5,
      5,   0,   0,   5,   5, -10,   0,   5,
      5,  10,  10, -20, -20,  10,  15,   5,
      0,   0,   0,   0,   0,   0,   0,   0,
};
constexpr int kPawnEg[64] = {
      0,   0,   0,   0,   0,   0,   0,   0,
    150, 145, 135, 125, 125, 135, 145, 150,
     90,  85,  75,  65,  65,  75,  85,  90,
     45,  40,  35,  30,  30,  35,  40,  45,
     25,  22,  18,  15,  15,  18,  22,  25,
     10,  10,   5,   5,   5,   5,  10,  10,
      5,   5,   5,   5,   5,   5,   5,   5,
      0,   0,   0,   0,   0,   0,   0,   0,
};
constexpr int kKnightMg[64] = {
    -60, -40, -30, -30, -30, -30, -40, -60,
    -40, -20,   0,  10,  10,   0, -20, -40,
    -30,   5,  15,  20,  20,  15,   5, -30,
    -30,   5,  20,  25,  25,  20,   5, -30,
    -30,   0,  15,  20,  20,  15,   0, -30,
    -30,   5,  12,  15,  15,  12,   5, -30,
    -40, -20,   0,   5,   5,   0, -20, -40,
    -55, -30, -30, -30, -30, -30, -30, -55,
};
constexpr int kKnightEg[64] = {
    -50, -35, -25, -20, -20, -25, -35, -50,
    -35, -15,   0,   5,   5,   0, -15, -35,
    -25,   0,  10,  15,  15,  10,   0, -25,
    -20,   5,  15,  20,  20,  15,   5, -20,
    -20,   5,  15,  20,  20,  15,   5, -20,
    -25,   0,  10,  15,  15,  10,   0, -25,
    -35, -15,   0,   5,   5,   0, -15, -35,
    -50, -35, -25, -20, -20, -25, -35, -50,
};
constexpr int kBishopMg[64] = {
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10,   0,   0,   0,   0,   0,   0, -10,
    -10,   0,   5,  10,  10,   5,   0, -10,
    -10,   5,   5,  15,  15,   5,   5, -10,
    -10,   0,  12,  15,  15,  12,   0, -10,
    -10,  10,  10,  10,  10,  10,  10, -10,
    -10,  15,   0,   5,   5,   0,  15, -10,
    -20, -10, -15, -10, -10, -15, -10, -20,
};
constexpr int kBishopEg[64] = {
    -15, -10,  -8,  -5,  -5,  -8, -10, -15,
    -10,  -3,   0,   2,   2,   0,  -3, -10,
     -8,   0,   5,   8,   8,   5,   0,  -8,
     -5,   2,   8,  12,  12,   8,   2,  -5,
     -5,   2,   8,  12,  12,   8,   2,  -5,
     -8,   0,   5,   8,   8,   5,   0,  -8,
    -10,  -3,   0,   2,   2,   0,  -3, -10,
    -15, -10,  -8,  -5,  -5,  -8, -10, -15,
};
constexpr int kRookMg[64] = {
     10,  10,  10,  15,  15,  10,  10,  10,
     20,  25,  25,  25,  25,  25,  25,  20,
     -5,   0,   0,   0,   0,   0,   0,  -5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
    -10,  -5,   0,   0,   0,   0,  -5, -10,
     -5,  -5,   0,  10,  10,   5,  -5,  -5,
};
constexpr int kRookEg[64] = {
     10,  10,  10,  10,  10,  10,  10,  10,
     12,  12,  12,  12,  12,  12,  12,  12,
      5,   5,   5,   5,   5,   5,   5,   5,
      0,   0,   0,   0,   0,   0,   0,   0,
      0,   0,   0,   0,   0,   0,   0,   0,
     -3,  -3,  -3,  -3,  -3,  -3,  -3,  -3,
     -5,  -5,  -5,  -5,  -5,  -5,  -5,  -5,
     -5,  -5,  -3,   0,   0,  -3,  -5,  -5,
};
constexpr int kQueenMg[64] = {
    -20, -10, -10,  -5,  -5, -10, -10, -20,
    -10,   0,   0,   0,   0,   0,   0, -10,
    -10,   0,   5,   5,   5,   5,   0, -10,
     -5,   0,   5,   5,   5,   5,   0,  -5,
     -5,   0,   5,   5,   5,   5,   0,  -5,
    -10,   5,   5,   5,   5,   5,   0, -10,
    -10,   0,   5,   0,   0,   0,   0, -10,
    -20, -10, -10,   0,  -5, -10, -10, -20,
};
constexpr int kQueenEg[64] = {
    -20, -10, -10,  -5,  -5, -10, -10, -20,
    -10,   0,   5,   5,   5,   5,   0, -10,
    -10,   5,  10,  10,  10,  10,   5, -10,
     -5,   5,  10,  15,  15,  10,   5,  -5,
     -5,   5,  10,  15,  15,  10,   5,  -5,
    -10,   5,  10,  10,  10,  10,   5, -10,
    -10,   0,   5,   5,   5,   5,   0, -10,
    -20, -10, -10,  -5,  -5, -10, -10, -20,
};
constexpr int kKingMg[64] = {
    -40, -50, -50, -60, -60, -50, -50, -40,
    -40, -50, -50, -60, -60, -50, -50, -40,
    -40, -50, -50, -60, -60, -50, -50, -40,
    -40, -50, -50, -60, -60, -50, -50, -40,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
     10,  10, -10, -20, -20, -10,  10,  10,
     20,  35,  15, -10,   0,  -5,  40,  20,
};
constexpr int kKingEg[64] = {
    -50, -35, -25, -20, -20, -25, -35, -50,
    -30, -15,   0,   5,   5,   0, -15, -30,
    -25,   0,  20,  30,  30,  20,   0, -25,
    -20,   5,  30,  40,  40,  30,   5, -20,
    -20,   5,  30,  40,  40,  30,   5, -20,
    -25,   0,  20,  30,  30,  20,   0, -25,
    -30, -15,   0,   0,   0,   0, -15, -30,
    -50, -35, -25, -20, -20, -25, -35, -50,
};
// clang-format on

constexpr const int* kMgTables[6] = {kPawnMg, kKnightMg, kBishopMg, kRookMg, kQueenMg, kKingMg};
constexpr const int* kEgTables[6] = {kPawnEg, kKnightEg, kBishopEg, kRookEg, kQueenEg, kKingEg};
constexpr int kMgValue[6] = {85, 320, 335, 480, 960, 0};
constexpr int kEgValue[6] = {105, 290, 305, 520, 930, 0};
constexpr int kPhaseWeight[6] = {0, 1, 1, 2, 4, 0};
constexpr int kMaxPhase = 24;

constexpr int kBishopPairMg = 25, kBishopPairEg = 45;
constexpr int kDoubledPawnMg = -10, kDoubledPawnEg = -20;
constexpr int kIsolatedPawnMg = -10, kIsolatedPawnEg = -12;
constexpr int kRookOpenFileMg = 25, kRookSemiOpenFileMg = 12;
constexpr int kTempo = 12;

// Tablas pieza-casilla combinadas con el material, precalculadas por pieza y casilla
struct Tables {
    int mg[12][64];
    int eg[12][64];
    constexpr Tables() : mg{}, eg{} {
        for (int pt = 0; pt < 6; ++pt) {
            for (int sq = 0; sq < 64; ++sq) {
                mg[pt][sq] = kMgValue[pt] + kMgTables[pt][sq ^ 56];
                eg[pt][sq] = kEgValue[pt] + kEgTables[pt][sq ^ 56];
                mg[pt + 6][sq] = kMgValue[pt] + kMgTables[pt][sq];
                eg[pt + 6][sq] = kEgValue[pt] + kEgTables[pt][sq];
            }
        }
    }
};
constexpr Tables kTables;

void pawnStructure(const Position& pos, Color c, int& mg, int& eg) {
    const Bitboard pawns = pos.pieces(c, PAWN);
    for (int f = 0; f < 8; ++f) {
        const int count = popcount(pawns & fileBB(f));
        if (!count) continue;
        if (count > 1) {
            mg += kDoubledPawnMg * (count - 1);
            eg += kDoubledPawnEg * (count - 1);
        }
        Bitboard neighbours = (f > 0 ? fileBB(f - 1) : 0) | (f < 7 ? fileBB(f + 1) : 0);
        if (!(pawns & neighbours)) {
            mg += kIsolatedPawnMg * count;
            eg += kIsolatedPawnEg * count;
        }
    }
}

}  // namespace

int pstShape(PieceType pt, int index, bool endgame) {
    return (endgame ? kEgTables : kMgTables)[pt][index];
}

int material(const Position& pos, Color c) {
    int total = 0;
    for (int pt = PAWN; pt < KING; ++pt) total += kPieceValue[pt] * popcount(pos.pieces(c, PieceType(pt)));
    return total;
}

int evaluate(const Position& pos) {
    int mg[2] = {0, 0}, eg[2] = {0, 0};
    int phase = 0;

    Bitboard occ = pos.pieces();
    while (occ) {
        const Square sq = popLsb(occ);
        const Piece p = pos.pieceOn(sq);
        const Color c = colorOf(p);
        mg[c] += kTables.mg[p][sq];
        eg[c] += kTables.eg[p][sq];
        phase += kPhaseWeight[typeOf(p)];
    }

    for (Color c : {WHITE, BLACK}) {
        if (moreThanOne(pos.pieces(c, BISHOP))) {
            mg[c] += kBishopPairMg;
            eg[c] += kBishopPairEg;
        }
        pawnStructure(pos, c, mg[c], eg[c]);

        Bitboard rooks = pos.pieces(c, ROOK);
        while (rooks) {
            const Bitboard file = fileBB(fileOf(popLsb(rooks)));
            if (!(file & pos.pieces(PAWN))) mg[c] += kRookOpenFileMg;
            else if (!(file & pos.pieces(c, PAWN))) mg[c] += kRookSemiOpenFileMg;
        }
    }

    if (phase > kMaxPhase) phase = kMaxPhase;
    const Color us = pos.sideToMove();
    const int mgScore = mg[us] - mg[~us];
    const int egScore = eg[us] - eg[~us];
    return (mgScore * phase + egScore * (kMaxPhase - phase)) / kMaxPhase + kTempo;
}

}  // namespace chess::eval
