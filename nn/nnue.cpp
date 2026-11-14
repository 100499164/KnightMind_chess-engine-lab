#include "nn/nnue.h"

#include <algorithm>
#include <cstring>
#include <memory>

namespace chess::nnue {

namespace {

constexpr char kMagic[4] = {'N', 'N', 'U', 'E'};
constexpr uint32_t kVersion = 1;

template <typename T>
bool read(const uint8_t*& p, const uint8_t* end, T* dst, std::size_t count) {
    const std::size_t bytes = sizeof(T) * count;
    if (std::size_t(end - p) < bytes) return false;
    std::memcpy(dst, p, bytes);
    p += bytes;
    return true;
}

}  // namespace

}  // namespace chess::nnue

// Definidos en el fichero generado por cmake/embed.cmake a partir de nets/default.nnue
extern const uint8_t kDefaultNnue[];
extern const std::size_t kDefaultNnueSize;

namespace chess::nnue {

const Network* defaultNetwork() {
    static const std::unique_ptr<Network> net = [] {
        auto n = std::make_unique<Network>();
        if (!load(*n, kDefaultNnue, kDefaultNnueSize)) n.reset();
        return n;
    }();
    return net.get();
}

bool load(Network& net, const uint8_t* data, std::size_t size) {
    const uint8_t* p = data;
    const uint8_t* end = data + size;
    char magic[4];
    uint32_t version = 0, hidden = 0;
    if (!read(p, end, magic, 4) || std::memcmp(magic, kMagic, 4) != 0) return false;
    if (!read(p, end, &version, 1) || version != kVersion) return false;
    if (!read(p, end, &hidden, 1) || hidden != uint32_t(kHidden)) return false;
    return read(p, end, net.ftWeights, kInputs * kHidden) && read(p, end, net.ftBiases, kHidden) &&
           read(p, end, net.outWeights, 2 * kHidden) && read(p, end, &net.outBias, 1) && p == end;
}

void refresh(const Network& net, const Position& pos, Accumulator& acc) {
    for (Color c : {WHITE, BLACK}) std::memcpy(acc.values[c], net.ftBiases, sizeof(net.ftBiases));
    Bitboard occ = pos.pieces();
    while (occ) {
        const Square sq = popLsb(occ);
        addPiece(net, acc, pos.pieceOn(sq), sq);
    }
}

// Los bucles internos son simples a propósito: el compilador los vectoriza (SSE/AVX o SIMD128 en WASM)
void addPiece(const Network& net, Accumulator& acc, Piece piece, int sq) {
    for (Color c : {WHITE, BLACK}) {
        const int16_t* w = &net.ftWeights[featureIndex(c, piece, sq) * kHidden];
        int16_t* v = acc.values[c];
        for (int i = 0; i < kHidden; ++i) v[i] += w[i];
    }
}

void removePiece(const Network& net, Accumulator& acc, Piece piece, int sq) {
    for (Color c : {WHITE, BLACK}) {
        const int16_t* w = &net.ftWeights[featureIndex(c, piece, sq) * kHidden];
        int16_t* v = acc.values[c];
        for (int i = 0; i < kHidden; ++i) v[i] -= w[i];
    }
}

void movePiece(const Network& net, Accumulator& acc, Piece piece, int from, int to) {
    for (Color c : {WHITE, BLACK}) {
        const int16_t* wf = &net.ftWeights[featureIndex(c, piece, from) * kHidden];
        const int16_t* wt = &net.ftWeights[featureIndex(c, piece, to) * kHidden];
        int16_t* v = acc.values[c];
        for (int i = 0; i < kHidden; ++i) v[i] += wt[i] - wf[i];
    }
}

int evaluate(const Network& net, const Accumulator& acc, Color stm) {
    // SCReLU: clamp(x, 0, QA)^2, ponderado por los pesos de salida.
    // Con |w| <= 127 (garantizado al entrenar) cada término cabe en 255 * 127 * 255 y la suma de
    // 256 términos en int32 (< 2^31), así que se puede vectorizar sin pasar a 64 bits.
    auto half = [&](const int16_t* v, const int16_t* w) {
        int32_t sum = 0;
        for (int i = 0; i < kHidden; ++i) {
            const int32_t x = std::clamp<int32_t>(v[i], 0, QA);
            sum += (x * w[i]) * x;
        }
        return int64_t(sum);
    };
    int64_t out = half(acc.values[stm], net.outWeights) + half(acc.values[~stm], net.outWeights + kHidden);
    out = out / QA + net.outBias;              // escala QA * QB
    return int(out * kScale / (QA * QB));
}

}  // namespace chess::nnue
