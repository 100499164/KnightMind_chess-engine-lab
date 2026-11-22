// `chess_cli evolve`: evoluciona los 45 pesos de la evaluación del motor Evolutivo.
//
// Se parte de una población de genomas aleatorios. Cada generación, cada individuo juega varias
// partidas (por nodos, para que el resultado no dependa de la carga de la máquina) contra rivales
// de la misma población; los mejores se reproducen por selección por torneo, cruce uniforme y
// mutación gaussiana, y los dos mejores pasan intactos (elitismo). Cada pocas generaciones el mejor
// genoma se mide contra la evaluación clásica escrita a mano: esa es la curva que muestra la web.
#include "cli/evolve.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <random>
#include <sstream>
#include <thread>

#include "cli/arena.h"
#include "engines/alphabeta.h"
#include "engines/evolved.h"

namespace chess {

namespace {

using evolved::Genome;
using evolved::kNumParams;
using evolved::kParams;

Genome randomGenome(std::mt19937_64& rng) {
    Genome g;
    for (int i = 0; i < kNumParams; ++i) g[i] = std::uniform_int_distribution<int>(kParams[i].lo, kParams[i].hi)(rng);
    return g;
}

Genome crossover(const Genome& a, const Genome& b, std::mt19937_64& rng) {
    Genome c;
    for (int i = 0; i < kNumParams; ++i) c[i] = (rng() & 1) ? a[i] : b[i];
    return c;
}

void mutate(Genome& g, std::mt19937_64& rng, double rate, double sigma) {
    std::uniform_real_distribution<double> u(0.0, 1.0);
    std::normal_distribution<double> n(0.0, 1.0);
    for (int i = 0; i < kNumParams; ++i) {
        if (u(rng) >= rate) continue;
        const double range = kParams[i].hi - kParams[i].lo;
        g[i] = std::clamp(int(std::lround(g[i] + n(rng) * sigma * range)), kParams[i].lo, kParams[i].hi);
    }
}

struct Match {
    int a, b;        // índices en la población (b = -1: rival de referencia)
    Position opening;
    bool aWhite;
};

// Puntos de `a` (1, 0.5, 0) en cada partida
std::vector<double> playAll(const std::vector<Genome>& pop, const std::vector<Match>& matches, uint64_t nodes,
                            int threads) {
    std::vector<double> scores(matches.size(), 0.0);
    std::atomic<std::size_t> next{0};
    auto worker = [&] {
        EvolvedEngine ea(pop[0]), eb(pop[0]);
        AlphaBetaEngine classic;
        SearchLimits limits;
        limits.nodes = nodes;
        for (std::size_t i; (i = next++) < matches.size();) {
            const Match& m = matches[i];
            ea.setGenome(pop[m.a]);
            Engine* other = &classic;
            if (m.b >= 0) {
                eb.setGenome(pop[m.b]);
                other = &eb;
            }
            GameEndReason reason;
            const GameResult r = m.aWhite ? playGame(ea, *other, m.opening, limits, reason, 300)
                                          : playGame(*other, ea, m.opening, limits, reason, 300);
            scores[i] = r == GameResult::DRAW ? 0.5 : ((r == GameResult::WHITE_WINS) == m.aWhite ? 1.0 : 0.0);
        }
    };
    std::vector<std::thread> pool;
    for (int t = 0; t < threads; ++t) pool.emplace_back(worker);
    for (auto& t : pool) t.join();
    return scores;
}

}  // namespace

int cmdEvolve(const std::vector<std::string>& args) {
    const int popSize = std::stoi(cliOption(args, "--pop", "32"));
    const int gens = std::stoi(cliOption(args, "--gens", "120"));
    const int opponents = std::stoi(cliOption(args, "--games", "4"));  // rivales por individuo (2 partidas cada uno)
    const uint64_t nodes = std::stoull(cliOption(args, "--nodes", "2500"));
    const int threads = std::stoi(cliOption(args, "--threads", "8"));
    const int anchorEvery = std::stoi(cliOption(args, "--anchor-every", "5"));
    const int anchorGames = std::stoi(cliOption(args, "--anchor-games", "40"));
    const std::string outPath = cliOption(args, "--out", "nets/evolved.txt");
    const std::string logPath = cliOption(args, "--log", "web/src/data/evolution.json");
    std::mt19937_64 rng(std::stoull(cliOption(args, "--seed", "1")));

    std::vector<Genome> pop(popSize);
    for (auto& g : pop) g = randomGenome(rng);

    std::ostringstream log;
    log << "{\n  \"settings\": {\"population\": " << popSize << ", \"opponents\": " << opponents
        << ", \"nodes\": " << nodes << ", \"anchorGames\": " << anchorGames << "},\n  \"generations\": [";
    bool firstEntry = true;
    const auto t0 = std::chrono::steady_clock::now();
    Genome best = pop[0];

    for (int gen = 0; gen <= gens; ++gen) {
        // Cada individuo juega contra `opponents` rivales al azar, con cada apertura por los dos lados
        std::vector<Match> matches;
        for (int i = 0; i < popSize; ++i) {
            for (int k = 0; k < opponents; ++k) {
                int j = std::uniform_int_distribution<int>(0, popSize - 2)(rng);
                if (j >= i) ++j;
                const Position opening = randomOpening(rng, 4);
                matches.push_back({i, j, opening, true});
                matches.push_back({i, j, opening, false});
            }
        }
        const std::vector<double> scores = playAll(pop, matches, nodes, threads);
        std::vector<double> fitness(popSize, 0.0);
        std::vector<int> played(popSize, 0);
        for (std::size_t m = 0; m < matches.size(); ++m) {
            fitness[matches[m].a] += scores[m];
            fitness[matches[m].b] += 1.0 - scores[m];
            ++played[matches[m].a];
            ++played[matches[m].b];
        }
        for (int i = 0; i < popSize; ++i) fitness[i] /= std::max(1, played[i]);

        std::vector<int> order(popSize);
        for (int i = 0; i < popSize; ++i) order[i] = i;
        std::sort(order.begin(), order.end(), [&](int a, int b) { return fitness[a] > fitness[b]; });
        best = pop[order[0]];

        // Medida objetiva: el mejor contra la evaluación clásica escrita a mano
        if (gen % anchorEvery == 0 || gen == gens) {
            std::vector<Genome> one{best};
            std::vector<Match> anchor;
            for (int k = 0; k < anchorGames / 2; ++k) {
                const Position opening = randomOpening(rng, 4);
                anchor.push_back({0, -1, opening, true});
                anchor.push_back({0, -1, opening, false});
            }
            const std::vector<double> s = playAll(one, anchor, nodes, threads);
            double total = 0;
            for (double x : s) total += x;
            const double score = total / double(anchor.size());
            const double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
            std::cout << "gen " << std::setw(3) << gen << "  vs clásica " << std::fixed << std::setprecision(1)
                      << score * 100 << " %  P " << best[evolved::PAWN_MG] << " N " << best[evolved::KNIGHT_MG]
                      << " B " << best[evolved::BISHOP_MG] << " R " << best[evolved::ROOK_MG] << " Q "
                      << best[evolved::QUEEN_MG] << "  (" << int(secs) << " s)" << std::endl;
            log << (firstEntry ? "\n" : ",\n") << "    {\"gen\": " << gen << ", \"anchorScore\": " << std::setprecision(4)
                << score << ", \"material\": [" << best[evolved::PAWN_MG] << ", " << best[evolved::KNIGHT_MG] << ", "
                << best[evolved::BISHOP_MG] << ", " << best[evolved::ROOK_MG] << ", " << best[evolved::QUEEN_MG]
                << "]}";
            firstEntry = false;
            std::ofstream(outPath) << evolved::serialize(best);
        }
        if (gen == gens) break;

        // Nueva generación: élite + hijos de padres elegidos por torneo de tamaño 3
        auto pick = [&] {
            int b = std::uniform_int_distribution<int>(0, popSize - 1)(rng);
            for (int k = 0; k < 2; ++k) {
                const int c = std::uniform_int_distribution<int>(0, popSize - 1)(rng);
                if (fitness[c] > fitness[b]) b = c;
            }
            return b;
        };
        // La mutación se va enfriando: exploración al principio, ajuste fino al final
        const double sigma = 0.12 * (1.0 - 0.75 * gen / double(gens));
        std::vector<Genome> next{pop[order[0]], pop[order[1]]};
        while (int(next.size()) < popSize) {
            Genome child = crossover(pop[pick()], pop[pick()], rng);
            mutate(child, rng, 0.15, sigma);
            next.push_back(child);
        }
        pop = std::move(next);
    }

    log << "\n  ],\n  \"genome\": {";
    for (int i = 0; i < kNumParams; ++i) log << (i ? ", " : "") << "\"" << kParams[i].name << "\": " << best[i];
    log << "}\n}\n";
    std::ofstream(logPath) << log.str();
    std::ofstream(outPath) << evolved::serialize(best);
    std::cout << "Mejor genoma en " << outPath << ", historial en " << logPath << "\n";
    return 0;
}

}  // namespace chess
