#include "cli/calibrate.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <map>
#include <mutex>
#include <random>
#include <regex>
#include <sstream>
#include <thread>

#include "cli/arena.h"
#include "core/game.h"
#include "core/movegen.h"
#include "engines/engine.h"

namespace chess {

namespace {

// Las mismas fórmulas que web/src/game/review.ts
double winPercent(int score) {
    if (isMateScore(score)) return score > 0 ? 100.0 : 0.0;
    return 50.0 + 50.0 * (2.0 / (1.0 + std::exp(-0.00368208 * score)) - 1.0);
}

double moveAccuracy(double loss) {
    const double a = 103.1668 * std::exp(-0.04354 * std::max(0.0, loss)) - 3.1669;
    return std::clamp(a, 0.0, 100.0);
}

struct EngineElo {
    std::string id;
    int elo;
};

// Lee los motores y su Elo de results.json (formato fijo que escribe `chess_cli tournament`)
std::vector<EngineElo> readResults(const std::string& path) {
    std::ifstream in(path);
    std::stringstream ss;
    ss << in.rdbuf();
    const std::string text = ss.str();
    std::vector<EngineElo> out;
    const std::regex re(R"(\"id\":\s*\"([a-z0-9]+)\",\s*\"elo\":\s*(-?\d+))");
    for (auto it = std::sregex_iterator(text.begin(), text.end(), re); it != std::sregex_iterator(); ++it)
        out.push_back({(*it)[1], std::stoi((*it)[2])});
    return out;
}

struct Tally {
    double sum = 0;
    int moves = 0;
    double contestedSum = 0;  // solo jugadas desde posiciones disputadas (20–80 % de ganar)
    int contested = 0;
};

// Una partida del motor contra sí mismo, analizada jugada a jugada. Devuelve la suma de precisiones.
Tally playAndReview(const std::string& id, std::mt19937_64& rng, int movetimeMs, uint64_t nodes, int maxPlies) {
    auto white = createEngine(id), black = createEngine(id), judge = createEngine("nnue");
    Position pos = randomOpening(rng, 6);
    SearchLimits play;
    play.movetimeMs = movetimeMs;
    std::vector<Move> moves;
    std::vector<Position> positions{pos};
    white->newGame();
    black->newGame();
    for (int ply = 0; ply < maxPlies && gameStatus(pos).result == GameResult::ONGOING; ++ply) {
        Engine& side = pos.sideToMove() == WHITE ? *white : *black;
        const Move m = side.search(pos, play, nullptr);
        pos.makeMove(m);
        moves.push_back(m);
        positions.push_back(Position(pos.fen()));
    }

    // Evaluación de cada posición desde el bando al turno, y la mejor jugada según NNUE
    SearchLimits judgeLimits;
    judgeLimits.nodes = nodes;
    std::vector<int> evals(positions.size(), 0);
    std::vector<Move> bests(positions.size());
    judge->newGame();
    for (std::size_t i = 0; i < positions.size(); ++i) {
        Position& p = positions[i];
        const GameStatus st = gameStatus(p);
        if (st.result != GameResult::ONGOING) {
            evals[i] = st.reason == GameEndReason::CHECKMATE ? -kMateScore : 0;
            continue;
        }
        int score = 0;
        bests[i] = judge->search(p, judgeLimits, [&](const SearchInfo& info) { score = info.score; });
        evals[i] = score;
    }

    Tally t;
    for (std::size_t i = 0; i < moves.size(); ++i) {
        MoveList legal;
        generateLegal(positions[i], legal);
        if (legal.size() == 1) continue;  // las forzadas no cuentan, como en la web
        const double loss =
            moves[i] == bests[i] ? 0.0 : std::max(0.0, winPercent(evals[i]) - winPercent(-evals[i + 1]));
        t.sum += moveAccuracy(loss);
        ++t.moves;
        const double wp = winPercent(evals[i]);
        if (wp >= 20 && wp <= 80) {
            t.contestedSum += moveAccuracy(loss);
            ++t.contested;
        }
    }
    return t;
}

}  // namespace

int cmdCalibrate(const std::vector<std::string>& args) {
    const std::string resultsPath = cliOption(args, "--results", "web/src/data/results.json");
    const std::string outPath = cliOption(args, "--out", "web/src/data/accuracy-elo.json");
    const int games = std::stoi(cliOption(args, "--games", "12"));
    const int movetimeMs = std::stoi(cliOption(args, "--movetime", "100"));
    const uint64_t nodes = std::stoull(cliOption(args, "--nodes", "200000"));
    const int maxPlies = std::stoi(cliOption(args, "--max-plies", "160"));
    const int threads = std::max(1, std::stoi(cliOption(args, "--threads", std::to_string(std::thread::hardware_concurrency()))));

    const std::vector<EngineElo> engines = readResults(resultsPath);
    if (engines.size() < 2) {
        std::cerr << "No hay resultados del torneo en " << resultsPath << "\n";
        return 1;
    }

    // Una tarea por partida; cada hilo crea sus propios motores
    std::vector<std::pair<int, int>> tasks;
    for (int e = 0; e < int(engines.size()); ++e)
        for (int g = 0; g < games; ++g) tasks.push_back({e, g});
    std::vector<Tally> tallies(engines.size());
    std::atomic<std::size_t> next{0};
    std::atomic<int> done{0};
    std::mutex mutex;
    auto worker = [&]() {
        for (std::size_t k; (k = next++) < tasks.size();) {
            const auto [e, g] = tasks[k];
            std::mt19937_64 rng(1000003ULL * (e + 1) + g);
            const Tally t = playAndReview(engines[e].id, rng, movetimeMs, nodes, maxPlies);
            std::lock_guard lock(mutex);
            tallies[e].sum += t.sum;
            tallies[e].moves += t.moves;
            tallies[e].contestedSum += t.contestedSum;
            tallies[e].contested += t.contested;
            std::cout << "\r" << ++done << "/" << tasks.size() << " partidas" << std::flush;
        }
    };
    std::vector<std::thread> pool;
    for (int i = 0; i < threads; ++i) pool.emplace_back(worker);
    for (auto& t : pool) t.join();
    std::cout << "\n";

    // Recta de mínimos cuadrados Elo = a + b·precisión, con la precisión en posiciones disputadas, que
    // separa mucho mejor a los motores (en posiciones ya decididas casi cualquier jugada "no pierde nada").
    // El motor aleatorio no entra en el ajuste: no juega al ajedrez y arrastraría la recta.
    const std::string skip = cliOption(args, "--skip", "random");
    std::vector<double> acc(engines.size()), contested(engines.size());
    std::vector<std::size_t> fitted;
    for (std::size_t i = 0; i < engines.size(); ++i) {
        acc[i] = tallies[i].moves ? tallies[i].sum / tallies[i].moves : 0;
        contested[i] = tallies[i].contested ? tallies[i].contestedSum / tallies[i].contested : 0;
        if (engines[i].id != skip && tallies[i].contested > 0) fitted.push_back(i);
    }
    double mx = 0, my = 0;
    for (std::size_t i : fitted) {
        mx += contested[i];
        my += engines[i].elo;
    }
    mx /= fitted.size();
    my /= fitted.size();
    double sxy = 0, sxx = 0, syy = 0;
    for (std::size_t i : fitted) {
        sxy += (contested[i] - mx) * (engines[i].elo - my);
        sxx += (contested[i] - mx) * (contested[i] - mx);
        syy += (engines[i].elo - my) * (engines[i].elo - my);
    }
    const double slope = sxx > 0 ? sxy / sxx : 0;
    const double intercept = my - slope * mx;
    const double r = sxx > 0 && syy > 0 ? sxy / std::sqrt(sxx * syy) : 0;
    int minElo = 1 << 30, maxElo = -(1 << 30);
    for (std::size_t i : fitted) {
        minElo = std::min(minElo, engines[i].elo);
        maxElo = std::max(maxElo, engines[i].elo);
    }

    std::ofstream out(outPath);
    out << std::fixed << std::setprecision(2);
    std::cout << std::fixed;
    out << "{\n  \"games\": " << games << ",\n  \"movetimeMs\": " << movetimeMs << ",\n  \"nodes\": " << nodes
        << ",\n  \"contested\": [20, 80],\n  \"slope\": " << slope << ",\n  \"intercept\": " << intercept
        << ",\n  \"r\": " << r << ",\n  \"minElo\": " << minElo << ",\n  \"maxElo\": " << maxElo
        << ",\n  \"engines\": [\n";
    for (std::size_t i = 0; i < engines.size(); ++i) {
        out << "    {\"id\": \"" << engines[i].id << "\", \"elo\": " << engines[i].elo << ", \"accuracy\": " << acc[i]
            << ", \"contestedAccuracy\": " << contested[i] << ", \"moves\": " << tallies[i].moves
            << ", \"contestedMoves\": " << tallies[i].contested << "}" << (i + 1 < engines.size() ? "," : "") << "\n";
        std::cout << std::setw(10) << engines[i].id << "  Elo " << std::setw(5) << engines[i].elo << "  precisión "
                  << std::setprecision(1) << acc[i] << "%  disputadas " << contested[i] << "% (" << tallies[i].contested
                  << ")\n";
    }
    out << "  ]\n}\n";
    std::cout << "Elo ≈ " << std::setprecision(1) << intercept << " + " << slope << " · precisión disputada   (r = "
              << std::setprecision(3) << r << ")\nEscrito en " << outPath << "\n";
    return 0;
}

}  // namespace chess
