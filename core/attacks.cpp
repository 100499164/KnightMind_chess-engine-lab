#include "attacks.h"

#include <cstdlib>
#include <vector>

namespace chess::attacks {

Bitboard pawnAttacks[2][64];
Bitboard knightAttacks[64];
Bitboard kingAttacks[64];
Magic bishopMagics[64];
Magic rookMagics[64];
Bitboard between[64][64];
Bitboard line[64][64];

namespace {

// 0x1480 entradas para alfiles + 0x19000 para torres (tamaños máximos con índices densos)
Bitboard bishopTable[0x1480];
Bitboard rookTable[0x19000];

// Ataques de una pieza deslizante calculados rayo a rayo (lento, solo para inicializar)
Bitboard slidingAttacks(int sq, Bitboard occupied, const int (*dirs)[2]) {
    Bitboard result = 0;
    for (int d = 0; d < 4; ++d) {
        int f = fileOf(sq) + dirs[d][0];
        int r = rankOf(sq) + dirs[d][1];
        while (f >= 0 && f < 8 && r >= 0 && r < 8) {
            Bitboard b = squareBB(makeSquare(f, r));
            result |= b;
            if (occupied & b) break;
            f += dirs[d][0];
            r += dirs[d][1];
        }
    }
    return result;
}

constexpr int kBishopDirs[4][2] = {{1, 1}, {1, -1}, {-1, 1}, {-1, -1}};
constexpr int kRookDirs[4][2] = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};

// Generador pseudoaleatorio determinista (xorshift64*) para buscar números mágicos
struct Prng {
    uint64_t s;
    uint64_t next() {
        s ^= s >> 12;
        s ^= s << 25;
        s ^= s >> 27;
        return s * 2685821657736338717ULL;
    }
    // Números con pocos bits activos: convergen mucho antes como magics
    uint64_t sparse() { return next() & next() & next(); }
};

void initMagics(Magic magics[64], Bitboard* table, const int (*dirs)[2]) {
    Prng rng{0x9E3779B97F4A7C15ULL};
    std::vector<Bitboard> occupancy(4096), reference(4096);
    std::vector<int> epoch(4096, 0);
    int currentEpoch = 0;

    for (int sq = 0; sq < 64; ++sq) {
        // Los bordes no influyen en el ataque, salvo que la pieza esté sobre ellos
        Bitboard edges = ((RANK_1 | RANK_8) & ~rankBB(rankOf(sq))) |
                         ((FILE_A | FILE_H) & ~fileBB(fileOf(sq)));

        Magic& m = magics[sq];
        m.mask = slidingAttacks(sq, 0, dirs) & ~edges;
        m.shift = 64 - popcount(m.mask);
        m.table = (sq == 0) ? table : magics[sq - 1].table + (1 << (64 - magics[sq - 1].shift));

        // Enumerar todos los subconjuntos de la máscara (truco Carry-Rippler)
        int size = 0;
        Bitboard b = 0;
        do {
            occupancy[size] = b;
            reference[size] = slidingAttacks(sq, b, dirs);
            ++size;
            b = (b - m.mask) & m.mask;
        } while (b);

        // Buscar un número mágico que no produzca colisiones destructivas
        for (int i = 0; i < size;) {
            do {
                m.magic = rng.sparse();
            } while (popcount((m.mask * m.magic) >> 56) < 6);

            ++currentEpoch;
            for (i = 0; i < size; ++i) {
                unsigned idx = m.index(occupancy[i]);
                if (epoch[idx] < currentEpoch) {
                    epoch[idx] = currentEpoch;
                    m.table[idx] = reference[i];
                } else if (m.table[idx] != reference[i]) {
                    break;
                }
            }
        }
    }
}

Bitboard stepAttacks(int sq, const int (*steps)[2], int count) {
    Bitboard result = 0;
    for (int i = 0; i < count; ++i) {
        int f = fileOf(sq) + steps[i][0];
        int r = rankOf(sq) + steps[i][1];
        if (f >= 0 && f < 8 && r >= 0 && r < 8) result |= squareBB(makeSquare(f, r));
    }
    return result;
}

}  // namespace

void init() {
    static bool initialized = false;
    if (initialized) return;
    initialized = true;

    constexpr int knightSteps[8][2] = {{1, 2}, {2, 1}, {2, -1}, {1, -2}, {-1, -2}, {-2, -1}, {-2, 1}, {-1, 2}};
    constexpr int kingSteps[8][2] = {{1, 0}, {1, 1}, {0, 1}, {-1, 1}, {-1, 0}, {-1, -1}, {0, -1}, {1, -1}};
    constexpr int whitePawnSteps[2][2] = {{-1, 1}, {1, 1}};
    constexpr int blackPawnSteps[2][2] = {{-1, -1}, {1, -1}};

    for (int sq = 0; sq < 64; ++sq) {
        knightAttacks[sq] = stepAttacks(sq, knightSteps, 8);
        kingAttacks[sq] = stepAttacks(sq, kingSteps, 8);
        pawnAttacks[WHITE][sq] = stepAttacks(sq, whitePawnSteps, 2);
        pawnAttacks[BLACK][sq] = stepAttacks(sq, blackPawnSteps, 2);
    }

    initMagics(bishopMagics, bishopTable, kBishopDirs);
    initMagics(rookMagics, rookTable, kRookDirs);

    for (int a = 0; a < 64; ++a) {
        for (int b = 0; b < 64; ++b) {
            between[a][b] = 0;
            line[a][b] = 0;
            if (a == b) continue;
            if (bishop(a, 0) & squareBB(b)) {
                between[a][b] = bishop(a, squareBB(b)) & bishop(b, squareBB(a));
                line[a][b] = (bishop(a, 0) & bishop(b, 0)) | squareBB(a) | squareBB(b);
            } else if (rook(a, 0) & squareBB(b)) {
                between[a][b] = rook(a, squareBB(b)) & rook(b, squareBB(a));
                line[a][b] = (rook(a, 0) & rook(b, 0)) | squareBB(a) | squareBB(b);
            }
        }
    }
}

}  // namespace chess::attacks
