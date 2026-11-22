// `chess_cli tournament`: todos contra todos entre los motores, con aperturas emparejadas (cada
// apertura aleatoria se juega dos veces cambiando los colores) y partidas en paralelo.
//
// El Elo sale de un modelo de Bradley-Terry ajustado por máxima verosimilitud (algoritmo MM de
// Hunter): P(i gana a j) = g_i / (g_i + g_j), con las tablas como media victoria. Se añade un
// empate virtual por emparejamiento para que un 100-0 no dé una diferencia infinita, y se ancla
// el motor aleatorio en 0.
#include "cli/tournament.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <ctime>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <random>
#include <sstream>
#include <thread>

#include "cli/arena.h"

namespace chess {

namespace {

struct Pairing {
    int a, b;
    int winsA = 0, draws = 0, winsB = 0;
};

std::vector<std::string> split(const std::string& s, char sep) {
    std::vector<std::string> out;
    std::stringstream ss(s);
    for (std::string item; std::getline(ss, item, sep);)
        if (!item.empty()) out.push_back(item);
    return out;
}

// Puntuaciones g_i del modelo de Bradley-Terry (MM); devuelve Elo = 400·log10(g_i / g_ancla)
std::vector<double> fitElo(int n, const std::vector<Pairing>& pairs, int anchor) {
    std::vector<double> wins(n, 0.0), g(n, 1.0);
    std::vector<std::vector<double>> games(n, std::vector<double>(n, 0.0));
    for (const auto& p : pairs) {
        // Empate virtual: +0,5 a cada uno y una partida más
        wins[p.a] += p.winsA + 0.5 * p.draws + 0.5;
        wins[p.b] += p.winsB + 0.5 * p.draws + 0.5;
        const double total = p.winsA + p.draws + p.winsB + 1.0;
        games[p.a][p.b] += total;
        games[p.b][p.a] += total;
    }
    for (int iter = 0; iter < 10000; ++iter) {
        double change = 0;
        for (int i = 0; i < n; ++i) {
            double denom = 0;
            for (int j = 0; j < n; ++j)
                if (j != i && games[i][j] > 0) denom += games[i][j] / (g[i] + g[j]);
            const double updated = denom > 0 ? wins[i] / denom : g[i];
            change = std::max(change, std::abs(std::log(updated / g[i])));
            g[i] = updated;
        }
        // Normalizar para evitar desbordes
        double mean = 0;
        for (double x : g) mean += std::log(x);
        mean /= n;
        for (double& x : g) x /= std::exp(mean);
        if (change < 1e-10) break;
    }
    std::vector<double> elo(n);
    for (int i = 0; i < n; ++i) elo[i] = 400.0 * std::log10(g[i] / g[anchor]);
    return elo;
}

std::string jsonEscape(const std::string& s) {
    std::string out;
    for (char c : s) {
        if (c == '"' || c == '\\') out += '\\';
        out += c;
    }
    return out;
}

}  // namespace

int cmdTournament(const std::vector<std::string>& args) {
    std::vector<std::string> ids;
    const std::string list = cliOption(args, "--engines", "");
    if (list.empty())
        for (const auto& e : availableEngines()) ids.push_back(e.id);
    else
        ids = split(list, ',');
    for (const auto& id : ids)
        if (!createEngine(id)) {
            std::cerr << "Motor desconocido: " << id << "\n";
            return 1;
        }
    const int gamesPerPair = std::max(2, std::stoi(cliOption(args, "--games", "20")) / 2 * 2);
    const int movetime = std::stoi(cliOption(args, "--movetime", "200"));
    const int threads = std::stoi(cliOption(args, "--threads", "8"));
    const std::string outPath = cliOption(args, "--out", "web/src/data/results.json");
    std::mt19937_64 rng(std::stoull(cliOption(args, "--seed", "2026")));

    const int n = int(ids.size());
    std::vector<Pairing> pairs;
    for (int a = 0; a < n; ++a)
        for (int b = a + 1; b < n; ++b) pairs.push_back({a, b});

    struct Job {
        int pair;
        Position opening;
        bool aWhite;
    };
    std::vector<Job> jobs;
    for (int p = 0; p < int(pairs.size()); ++p)
        for (int g = 0; g < gamesPerPair / 2; ++g) {
            const Position opening = randomOpening(rng, 6);
            jobs.push_back({p, opening, true});
            jobs.push_back({p, opening, false});
        }
    // Mezclar para que los hilos no se queden con todas las partidas lentas a la vez
    std::shuffle(jobs.begin(), jobs.end(), rng);

    std::mutex mtx;
    std::atomic<std::size_t> next{0};
    std::atomic<int> done{0};
    const auto t0 = std::chrono::steady_clock::now();
    auto worker = [&] {
        SearchLimits limits;
        limits.movetimeMs = movetime;
        for (std::size_t i; (i = next++) < jobs.size();) {
            const Job& job = jobs[i];
            Pairing& p = pairs[job.pair];
            auto a = createEngine(ids[p.a]);
            auto b = createEngine(ids[p.b]);
            GameEndReason reason;
            const GameResult r = job.aWhite ? playGame(*a, *b, job.opening, limits, reason)
                                            : playGame(*b, *a, job.opening, limits, reason);
            std::lock_guard<std::mutex> lock(mtx);
            if (r == GameResult::DRAW) ++p.draws;
            else if ((r == GameResult::WHITE_WINS) == job.aWhite) ++p.winsA;
            else ++p.winsB;
            const int d = ++done;
            if (d % 20 == 0 || d == int(jobs.size())) {
                const double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
                std::cout << "  " << d << "/" << jobs.size() << " partidas (" << int(secs) << " s)" << std::endl;
            }
        }
    };
    std::vector<std::thread> pool;
    for (int t = 0; t < threads; ++t) pool.emplace_back(worker);
    for (auto& t : pool) t.join();

    int anchor = 0;
    for (int i = 0; i < n; ++i)
        if (ids[i] == "random") anchor = i;
    const std::vector<double> elo = fitElo(n, pairs, anchor);

    std::vector<double> points(n, 0.0);
    std::vector<int> played(n, 0);
    for (const auto& p : pairs) {
        points[p.a] += p.winsA + 0.5 * p.draws;
        points[p.b] += p.winsB + 0.5 * p.draws;
        played[p.a] += p.winsA + p.draws + p.winsB;
        played[p.b] += p.winsA + p.draws + p.winsB;
    }
    std::vector<int> order(n);
    for (int i = 0; i < n; ++i) order[i] = i;
    std::sort(order.begin(), order.end(), [&](int x, int y) { return elo[x] > elo[y]; });

    std::cout << "\n" << std::left << std::setw(12) << "motor" << std::right << std::setw(7) << "Elo" << std::setw(9)
              << "puntos" << "\n";
    for (int i : order)
        std::cout << std::left << std::setw(12) << ids[i] << std::right << std::setw(7) << std::lround(elo[i])
                  << std::setw(9) << std::fixed << std::setprecision(1) << points[i] << "/" << played[i] << "\n";

    char date[16];
    const std::time_t now = std::time(nullptr);
    std::strftime(date, sizeof date, "%Y-%m-%d", std::localtime(&now));
    std::ofstream out(outPath);
    out << "{\n  \"date\": \"" << date << "\",\n  \"movetimeMs\": " << movetime << ",\n  \"gamesPerPair\": "
        << gamesPerPair << ",\n  \"engines\": [\n";
    for (std::size_t k = 0; k < order.size(); ++k) {
        const int i = order[k];
        out << "    {\"id\": \"" << jsonEscape(ids[i]) << "\", \"elo\": " << std::lround(elo[i])
            << ", \"points\": " << points[i] << ", \"games\": " << played[i] << "}" << (k + 1 < order.size() ? "," : "")
            << "\n";
    }
    out << "  ],\n  \"pairs\": [\n";
    for (std::size_t k = 0; k < pairs.size(); ++k) {
        const auto& p = pairs[k];
        out << "    {\"a\": \"" << ids[p.a] << "\", \"b\": \"" << ids[p.b] << "\", \"winsA\": " << p.winsA
            << ", \"draws\": " << p.draws << ", \"winsB\": " << p.winsB << "}" << (k + 1 < pairs.size() ? "," : "")
            << "\n";
    }
    out << "  ]\n}\n";
    std::cout << "\nResultados en " << outPath << "\n";
    return 0;
}

}  // namespace chess
