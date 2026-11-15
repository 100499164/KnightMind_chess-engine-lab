#include "nn/resnet.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <memory>

extern const uint8_t kDefaultAz[];
extern const std::size_t kDefaultAzSize;

namespace chess::resnet {

namespace {

constexpr int P = 10;        // lado del plano con borde
constexpr int PLANE = P * P;

float halfToFloat(uint16_t h) {
    const uint32_t sign = uint32_t(h >> 15) << 31;
    int exp = (h >> 10) & 0x1F;
    uint32_t mant = h & 0x3FF;
    uint32_t bits;
    if (exp == 0) {
        if (mant == 0) {
            bits = sign;
        } else {  // subnormal
            exp = 1;
            while (!(mant & 0x400)) {
                mant <<= 1;
                --exp;
            }
            mant &= 0x3FF;
            bits = sign | uint32_t(exp + 112) << 23 | mant << 13;
        }
    } else if (exp == 31) {
        bits = sign | 0x7F800000u | mant << 13;
    } else {
        bits = sign | uint32_t(exp + 112) << 23 | mant << 13;
    }
    float f;
    std::memcpy(&f, &bits, 4);
    return f;
}

struct Reader {
    const uint8_t* p;
    const uint8_t* end;
    bool ok = true;

    uint32_t u32() {
        if (end - p < 4) return ok = false, 0;
        uint32_t v;
        std::memcpy(&v, p, 4);
        p += 4;
        return v;
    }
    void floats(std::vector<float>& dst, std::size_t n) {
        dst.resize(n);
        if (std::size_t(end - p) < n * 2) {
            ok = false;
            return;
        }
        for (std::size_t i = 0; i < n; ++i) {
            uint16_t h;
            std::memcpy(&h, p + 2 * i, 2);
            dst[i] = halfToFloat(h);
        }
        p += n * 2;
    }
    void conv(Conv& c, int in, int out, int k) {
        c.in = in;
        c.out = out;
        c.k = k;
        floats(c.weights, std::size_t(out) * in * k * k);
        floats(c.bias, out);
    }
    void dense(Dense& d, int in, int out) {
        d.in = in;
        d.out = out;
        floats(d.weights, std::size_t(out) * in);
        floats(d.bias, out);
    }
};

// Disposición NHWC con borde: buffer[(fila + 1) * 10 + (columna + 1)][canal].
// Para cada casilla se acumulan todos los canales de salida a la vez: el bucle interno recorre
// pesos contiguos [tap][entrada][salida] y el compilador lo vectoriza. Las activaciones nulas
// (la mitad tras una ReLU, casi todas en los planos de entrada) se saltan.
inline float* at(float* buf, int channels, int row, int col) { return buf + ((row + 1) * P + col + 1) * channels; }
inline const float* at(const float* buf, int channels, int row, int col) {
    return buf + ((row + 1) * P + col + 1) * channels;
}

template <bool Relu>
void conv(const Conv& c, const float* in, float* out) {
    const int k = c.k, pad = k / 2, cin = c.in, cout = c.out;
    float acc[256];
    for (int y = 0; y < 8; ++y) {
        for (int x = 0; x < 8; ++x) {
            std::copy(c.bias.begin(), c.bias.end(), acc);
            for (int ky = 0; ky < k; ++ky) {
                for (int kx = 0; kx < k; ++kx) {
                    const float* src = at(in, cin, y + ky - pad, x + kx - pad);
                    const float* w = &c.weights[std::size_t(ky * k + kx) * cin * cout];
                    for (int i = 0; i < cin; ++i) {
                        const float a = src[i];
                        if (a == 0.0f) continue;
                        const float* wr = w + std::size_t(i) * cout;
                        for (int o = 0; o < cout; ++o) acc[o] += a * wr[o];
                    }
                }
            }
            float* dst = at(out, cout, y, x);
            for (int o = 0; o < cout; ++o) dst[o] = Relu ? std::max(acc[o], 0.0f) : acc[o];
        }
    }
}

// Reordena los pesos de [salida][entrada][k][k] (PyTorch) a [k*k][entrada][salida]
void toTapMajor(Conv& c) {
    std::vector<float> w(c.weights.size());
    for (int o = 0; o < c.out; ++o)
        for (int i = 0; i < c.in; ++i)
            for (int t = 0; t < c.k * c.k; ++t)
                w[(std::size_t(t) * c.in + i) * c.out + o] = c.weights[(std::size_t(o) * c.in + i) * c.k * c.k + t];
    c.weights = std::move(w);
}

}  // namespace

bool load(Network& net, const uint8_t* data, std::size_t size) {
    Reader r{data, data + size};
    if (size < 4 || std::memcmp(data, "AZNT", 4) != 0) return false;
    r.p += 4;
    if (r.u32() != 1) return false;
    net.filters = int(r.u32());
    net.blocks = int(r.u32());
    if (!r.ok || net.filters <= 0 || net.filters > 256 || net.blocks <= 0 || net.blocks > 40) return false;
    const int f = net.filters;

    r.conv(net.input, kInputPlanes, f, 3);
    net.body.resize(2 * net.blocks);
    for (Conv& c : net.body) r.conv(c, f, f, 3);
    r.conv(net.policyHidden, f, f, 1);
    r.conv(net.policyOut, f, 64, 1);
    r.conv(net.valueConv, f, 8, 1);
    r.dense(net.valueHidden, 8 * 64, 128);
    r.dense(net.valueOut, 128, 1);
    if (!r.ok || r.p != r.end) return false;
    toTapMajor(net.input);
    for (Conv& c : net.body) toTapMajor(c);
    toTapMajor(net.policyHidden);
    toTapMajor(net.policyOut);
    toTapMajor(net.valueConv);
    return true;
}

const Network* defaultNetwork() {
    static const std::unique_ptr<Network> net = [] {
        auto n = std::make_unique<Network>();
        if (!load(*n, kDefaultAz, kDefaultAzSize)) n.reset();
        return n;
    }();
    return net.get();
}

Evaluator::Evaluator(const Network& net) : net_(net) {
    const std::size_t channels = std::max(net.filters, 64);
    a_.assign(channels * PLANE, 0.0f);
    b_.assign(channels * PLANE, 0.0f);
    c_.assign(channels * PLANE, 0.0f);
    input_.assign(kInputPlanes * PLANE, 0.0f);
}

void Evaluator::evaluate(const Position& pos, Output& out) {
    // --- Codificación de la entrada (siempre desde el bando al turno)
    std::fill(input_.begin(), input_.end(), 0.0f);
    const Color us = pos.sideToMove();
    const int flip = us == WHITE ? 0 : 56;
    auto set = [&](int plane, int sq) { at(input_.data(), kInputPlanes, rankOf(sq), fileOf(sq))[plane] = 1.0f; };

    Bitboard occ = pos.pieces();
    while (occ) {
        const Square sq = popLsb(occ);
        const Piece p = pos.pieceOn(sq);
        set((colorOf(p) == us ? 0 : 6) + typeOf(p), sq ^ flip);
    }
    const int cr = pos.castlingRights();
    const bool rights[4] = {
        bool(cr & (us == WHITE ? WHITE_OO : BLACK_OO)), bool(cr & (us == WHITE ? WHITE_OOO : BLACK_OOO)),
        bool(cr & (us == WHITE ? BLACK_OO : WHITE_OO)), bool(cr & (us == WHITE ? BLACK_OOO : WHITE_OOO))};
    for (int i = 0; i < 4; ++i)
        if (rights[i])
            for (int sq = 0; sq < 64; ++sq) set(12 + i, sq);
    if (pos.enPassant() != NO_SQUARE) set(16, pos.enPassant() ^ flip);

    // --- Tronco residual
    const int f = net_.filters;
    float* x = a_.data();
    float* t = b_.data();
    float* y = c_.data();
    conv<true>(net_.input, input_.data(), x);
    for (int blk = 0; blk < net_.blocks; ++blk) {
        conv<true>(net_.body[2 * blk], x, t);
        conv<false>(net_.body[2 * blk + 1], t, y);
        for (int i = 0; i < f * PLANE; ++i) x[i] = std::max(x[i] + y[i], 0.0f);
    }

    // --- Política: canal = casilla de destino, posición = casilla de origen
    conv<true>(net_.policyHidden, x, t);
    conv<false>(net_.policyOut, t, y);
    for (int from = 0; from < 64; ++from) {
        const float* v = at(y, 64, rankOf(from), fileOf(from));
        for (int to = 0; to < 64; ++to) out.policy[from * 64 + to] = v[to];
    }

    // --- Valor (el aplanado de PyTorch es canal-mayor: flat[canal * 64 + casilla])
    conv<true>(net_.valueConv, x, t);
    float flat[8 * 64];
    for (int sq = 0; sq < 64; ++sq) {
        const float* v = at(t, 8, rankOf(sq), fileOf(sq));
        for (int ch = 0; ch < 8; ++ch) flat[ch * 64 + sq] = v[ch];
    }
    float hidden[128];
    for (int o = 0; o < 128; ++o) {
        float s = net_.valueHidden.bias[o];
        const float* w = &net_.valueHidden.weights[std::size_t(o) * 512];
        for (int i = 0; i < 512; ++i) s += w[i] * flat[i];
        hidden[o] = std::max(s, 0.0f);
    }
    float v = net_.valueOut.bias[0];
    for (int i = 0; i < 128; ++i) v += net_.valueOut.weights[i] * hidden[i];
    out.value = std::tanh(v);
}

}  // namespace chess::resnet
