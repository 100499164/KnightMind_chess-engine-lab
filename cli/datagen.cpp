// Generación de datos para entrenar la red NNUE: partidas del motor alfa-beta contra sí mismo.
// Se guardan posiciones tranquilas con la puntuación de la búsqueda y el resultado de la partida.
#include "cli/datagen.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <filesystem>
#include <iostream>
#include <iterator>
#include <memory>
#include <mutex>
#include <random>
#include <thread>
#include <vector>

#include "core/game.h"
#include "core/movegen.h"
#include "engines/engine.h"

namespace chess {

namespace {

constexpr int kOpeningPlies = 8;
constexpr int kMaxPlies = 400;
constexpr int kAdjudicateWin = 1500;   // |puntuación| para dar la partida por ganada
constexpr int kAdjudicateWinPlies = 4;
constexpr int kAdjudicateDrawPly = 160;
constexpr int kAdjudicateDrawPlies = 10;

PackedPosition pack(const Position& pos, int scoreWhite) {
    PackedPosition p{};
    int n = 0;
    Bitboard occ = pos.pieces();
    while (occ) {
        const Square sq = popLsb(occ);
        p.squares[n] = uint8_t(sq);
        p.pieces[n] = uint8_t(pos.pieceOn(sq));
        ++n;
    }
    for (; n < 32; ++n) {
        p.squares[n] = 0;
        p.pieces[n] = NO_PIECE;
    }
    p.score = int16_t(std::clamp(scoreWhite, -32000, 32000));
    p.stm = uint8_t(pos.sideToMove());
    return p;
}

PolicyPosition packPolicy(const Position& pos, int scoreWhite, Move best) {
    const PackedPosition base = pack(pos, scoreWhite);
    PolicyPosition p{};
    std::copy(std::begin(base.squares), std::end(base.squares), p.squares);
    std::copy(std::begin(base.pieces), std::end(base.pieces), p.pieces);
    p.score = base.score;
    p.stm = base.stm;
    const int promo = best.isPromotion() ? int(best.promotionType()) : 0;  // KNIGHT=1 .. QUEEN=4
    p.move = uint16_t(best.from() | (best.to() << 6) | (promo << 12));
    p.castling = uint8_t(pos.castlingRights());
    p.enPassant = uint8_t(pos.enPassant());
    return p;
}

bool randomOpening(std::mt19937_64& rng, Position& pos) {
    pos.setFen(kStartFen);
    for (int i = 0; i < kOpeningPlies; ++i) {
        MoveList moves;
        generateLegal(pos, moves);
        if (moves.empty()) return false;
        pos.makeMove(moves[std::uniform_int_distribution<std::size_t>(0, moves.size() - 1)(rng)]);
    }
    MoveList moves;
    generateLegal(pos, moves);
    return !moves.empty();
}

}  // namespace

int runDatagen(const DatagenOptions& opt) {
    if (!createEngine(opt.engine)) {
        std::cerr << "Motor desconocido: " << opt.engine << "\n";
        return 1;
    }
    // La carpeta de datos está ignorada en git: en un clon nuevo no existe todavía
    const std::filesystem::path parent = std::filesystem::path(opt.outPath).parent_path();
    std::error_code ec;
    if (!parent.empty()) std::filesystem::create_directories(parent, ec);
    std::FILE* out = std::fopen(opt.outPath.c_str(), "ab");
    if (!out) {
        std::cerr << "No se puede abrir " << opt.outPath << "\n";
        return 1;
    }

    std::mutex mtx;
    std::atomic<int> gamesDone{0};
    std::atomic<uint64_t> positions{0};
    const auto start = std::chrono::steady_clock::now();

    auto worker = [&](int threadId) {
        std::mt19937_64 rng(opt.seed * 1000003ULL + threadId);
        const std::unique_ptr<Engine> enginePtr = createEngine(opt.engine);
        Engine& engine = *enginePtr;
        SearchLimits limits;
        limits.nodes = opt.nodes;
        std::vector<PackedPosition> game;
        std::vector<PolicyPosition> policyGame;

        while (gamesDone.load() < opt.games) {
            Position pos;
            if (!randomOpening(rng, pos)) continue;
            engine.newGame();
            game.clear();
            policyGame.clear();

            // Descartar aperturas muy desequilibradas
            int score = 0;
            engine.search(pos, limits, [&](const SearchInfo& info) { score = info.score; });
            if (std::abs(score) > 300) continue;

            int result = 0;  // desde las blancas: 1, 0, -1
            int winStreak = 0, drawStreak = 0;
            bool finished = false;
            for (int ply = 0; ply < kMaxPlies && !finished; ++ply) {
                const GameStatus status = gameStatus(pos);
                if (status.result != GameResult::ONGOING) {
                    result = status.result == GameResult::WHITE_WINS ? 1 : status.result == GameResult::BLACK_WINS ? -1 : 0;
                    break;
                }

                score = 0;
                const Move best = engine.search(pos, limits, [&](const SearchInfo& info) { score = info.score; });
                if (!best) break;
                const int scoreWhite = pos.sideToMove() == WHITE ? score : -score;

                // Adjudicación para no gastar tiempo en finales decididos
                winStreak = std::abs(scoreWhite) >= kAdjudicateWin ? winStreak + 1 : 0;
                drawStreak = (ply >= kAdjudicateDrawPly && std::abs(scoreWhite) <= 10) ? drawStreak + 1 : 0;
                if (winStreak >= kAdjudicateWinPlies) {
                    result = scoreWhite > 0 ? 1 : -1;
                    finished = true;
                } else if (drawStreak >= kAdjudicateDrawPlies) {
                    result = 0;
                    finished = true;
                }

                // Solo posiciones "tranquilas": sin jaque, jugada no táctica y sin mates a la vista
                if (opt.policy) {
                    // La política necesita todas las posiciones, también las tácticas
                    if (!finished) policyGame.push_back(packPolicy(pos, scoreWhite, best));
                } else if (!finished && !pos.inCheck() && !best.isCapture() && !best.isPromotion() &&
                           !isMateScore(score)) {
                    game.push_back(pack(pos, scoreWhite));
                }

                pos.makeMove(best);
            }

            for (auto& p : game) p.result = int8_t(result);
            for (auto& p : policyGame) p.result = int8_t(result);

            std::lock_guard<std::mutex> lock(mtx);
            if (gamesDone.load() >= opt.games) break;
            if (opt.policy) {
                std::fwrite(policyGame.data(), sizeof(PolicyPosition), policyGame.size(), out);
                positions += policyGame.size();
            } else {
                std::fwrite(game.data(), sizeof(PackedPosition), game.size(), out);
                positions += game.size();
            }
            const int done = ++gamesDone;
            if (done % 100 == 0 || done == opt.games) {
                const double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count();
                std::cout << "partidas " << done << "/" << opt.games << "  posiciones " << positions.load()
                          << "  (" << int(positions.load() / std::max(secs, 1e-3)) << " pos/s)" << std::endl;
                std::fflush(out);
            }
        }
    };

    std::vector<std::thread> threads;
    for (int t = 0; t < opt.threads; ++t) threads.emplace_back(worker, t);
    for (auto& t : threads) t.join();
    std::fclose(out);
    std::cout << "Hecho: " << positions.load() << " posiciones en " << opt.outPath << "\n";
    return 0;
}

}  // namespace chess
