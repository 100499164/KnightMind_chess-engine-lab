#include "cli/puzzles.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <fstream>
#include <functional>
#include <iostream>
#include <map>
#include <mutex>
#include <random>
#include <set>
#include <sstream>
#include <thread>

#include "cli/arena.h"
#include "core/game.h"
#include "core/movegen.h"
#include "engines/analysis.h"
#include "engines/engine.h"

namespace chess {

namespace {

// Motores que juegan las partidas de las que salen los problemas: los flojos fallan y dejan táctica
const std::vector<std::string> kPlayers = {"alphabeta", "evolved", "pns", "mcts", "minimax", "policy", "greedy", "alphazero"};

// Puntos de probabilidad de ganar (0–100), con la misma curva que la web
double winPercent(int score) {
    if (isMateScore(score)) return score > 0 ? 100.0 : 0.0;
    return 50.0 + 50.0 * (2.0 / (1.0 + std::exp(-0.00368208 * score)) - 1.0);
}

struct Result {
    Move move;
    int score = 0;
    std::vector<Move> pv;
};

Result searchNodes(Engine& engine, const Position& pos, uint64_t nodes, const std::vector<Move>& excluded = {},
                   int depth = 0) {
    SearchLimits limits;
    limits.nodes = nodes;
    limits.depth = depth;
    limits.excluded = excluded;
    Result r;
    Position copy(pos.fen());
    r.move = engine.search(copy, limits, [&](const SearchInfo& info) {
        r.score = info.score;
        r.pv = info.pv;
    });
    return r;
}

// Material de cada bando en centipeones (sin reyes), leído de la FEN
int materialBalance(const Position& pos, Color side) {
    static const std::map<char, int> value = {{'p', 100}, {'n', 300}, {'b', 320}, {'r', 500}, {'q', 900}};
    const std::string fen = pos.fen();
    int white = 0, black = 0;
    for (char c : fen.substr(0, fen.find(' '))) {
        const auto it = value.find(char(std::tolower(c)));
        if (it == value.end()) continue;
        (std::isupper(c) ? white : black) += it->second;
    }
    return side == WHITE ? white - black : black - white;
}

// Final si quedan 13 puntos de piezas o menos entre los dos (como phaseOf en la web)
bool isEndgame(const Position& pos) {
    static const std::map<char, int> value = {{'n', 3}, {'b', 3}, {'r', 5}, {'q', 9}};
    const std::string fen = pos.fen();
    int total = 0;
    for (char c : fen.substr(0, fen.find(' '))) {
        const auto it = value.find(char(std::tolower(c)));
        if (it != value.end()) total += it->second;
    }
    return total <= 13;
}

bool isCheckmate(const Position& pos) {
    const GameStatus st = gameStatus(pos);
    return st.result != GameResult::ONGOING && st.reason == GameEndReason::CHECKMATE;
}

struct Puzzle {
    std::string fen;                 // antes de la jugada del rival que da pie al problema
    std::vector<std::string> moves;  // UCI: la jugada del rival y después la solución alternando bandos
    int rating = 0;
    std::vector<std::string> themes;
};

struct Options {
    uint64_t scanNodes = 60000;
    uint64_t verifyNodes = 400000;
    double uniqueGap = 25;  // puntos de probabilidad entre la mejor y la segunda para que sea la única
    int maxSolverMoves = 4;
};

// Intenta construir un problema desde `start` (le toca al que resuelve) tras la jugada `last` del rival
bool buildPuzzle(Engine& judge, const Position& before, Move last, const Options& opt, Puzzle& out) {
    Position start(before.fen());
    start.makeMove(last);
    start = Position(start.fen());
    const Color solver = start.sideToMove();
    const int startMaterial = materialBalance(start, solver);

    Position cur = start;
    std::vector<Move> line;
    bool mate = false, promotion = false;
    int solved = 0;
    for (int k = 0; k < opt.maxSolverMoves; ++k) {
        const Result best = searchNodes(judge, cur, opt.verifyNodes);
        if (best.move == Move::none()) return false;
        if (best.score < 0 || winPercent(best.score) < 75) return false;  // ya no gana
        const bool mateInOne = isMateScore(best.score) && mateInMoves(best.score) == 1;
        if (!mateInOne) {
            const Result second = searchNodes(judge, cur, opt.verifyNodes, {best.move});
            const bool bothMate = isMateScore(best.score) && isMateScore(second.score) && second.score > 0;
            const bool unique = second.move == Move::none() ||
                                (!bothMate && winPercent(best.score) - winPercent(second.score) >= opt.uniqueGap);
            if (!unique) return false;
        }
        // La primera jugada no puede ser recuperar sin más lo que acaba de capturar el rival
        if (k == 0 && before.pieceOn(last.to()) != NO_PIECE && best.move.to() == last.to()) return false;
        promotion |= best.move.isPromotion();
        line.push_back(best.move);
        cur.makeMove(best.move);
        cur = Position(cur.fen());
        ++solved;
        if (isCheckmate(cur)) {
            mate = true;
            break;
        }
        const Result reply = searchNodes(judge, cur, opt.verifyNodes);
        if (reply.move == Move::none()) return false;  // ahogado
        Position after = cur;
        after.makeMove(reply.move);
        // Final del problema: se ha ganado material de verdad (después de la mejor respuesta)
        if (materialBalance(after, solver) - startMaterial >= 200 && !isMateScore(best.score)) break;
        if (k + 1 == opt.maxSolverMoves) return false;
        line.push_back(reply.move);
        cur = Position(after.fen());
    }
    if (!mate && line.size() % 2 == 0) return false;

    // Comerse sin más una pieza que el rival ha dejado sin defensa es demasiado fácil: solo se queda uno
    // de cada seis, para que haya problemas de calentamiento sin que sean la mayoría
    const Piece victim = start.pieceOn(line[0].to());
    if (solved == 1 && !mate && victim != NO_PIECE && analysis::see(start, line[0]) >= analysis::kValue[typeOf(victim)] &&
        std::hash<std::string>{}(start.fen()) % 6 != 0)
        return false;

    // Dificultad: profundidad mínima a la que NNUE encuentra la primera jugada, más la longitud
    int depthNeeded = 12;
    for (int d = 1; d <= 12; ++d)
        if (searchNodes(judge, start, 0, {}, d).move == line[0]) {
            depthNeeded = d;
            break;
        }

    Position factsPos = start;
    const std::string facts = analysis::moveFacts(factsPos, line[0], {}, {});
    const bool fork = facts.find("\"fork\":[]") == std::string::npos;
    const bool sacrifice = facts.find("\"sacrifice\":null") == std::string::npos;

    out.fen = before.fen();
    out.moves = {last.toUci()};
    for (Move m : line) out.moves.push_back(m.toUci());
    if (mate) out.themes.push_back("mate");
    if (fork) out.themes.push_back("fork");
    if (sacrifice) out.themes.push_back("sacrifice");
    if (promotion) out.themes.push_back("promotion");
    if (isEndgame(start)) out.themes.push_back("endgame");
    if (!mate) out.themes.push_back("material");
    // Las capturas y los jaques se ven antes que una jugada tranquila
    Position afterFirst = start;
    afterFirst.makeMove(line[0]);
    const bool capture = start.pieceOn(line[0].to()) != NO_PIECE;
    const int visibility = capture ? 0 : afterFirst.inCheck() ? 80 : 220;
    const int rating = 500 + 120 * (depthNeeded - 1) + 200 * (solved - 1) + visibility + (sacrifice ? 200 : 0) +
                       (fork ? 60 : 0);
    out.rating = std::clamp(int(std::lround(rating / 10.0)) * 10, 400, 2400);
    return true;
}

}  // namespace

int cmdPuzzles(const std::vector<std::string>& args) {
    const std::string outPath = cliOption(args, "--out", "web/src/data/puzzles.json");
    const int target = std::stoi(cliOption(args, "--count", "300"));
    const int movetimeMs = std::stoi(cliOption(args, "--movetime", "40"));
    const uint64_t seed = std::stoull(cliOption(args, "--seed", "7"));
    const int threads = std::max(1, std::stoi(cliOption(args, "--threads", std::to_string(std::thread::hardware_concurrency()))));
    Options opt;
    opt.verifyNodes = std::stoull(cliOption(args, "--nodes", std::to_string(opt.verifyNodes)));

    std::vector<Puzzle> puzzles;
    std::set<std::string> seen;  // FEN de inicio sin contadores: sin repetidos
    std::mutex mutex;
    std::atomic<int> games{0};
    std::atomic<uint64_t> nextGame{0};

    auto worker = [&]() {
        auto judge = createEngine("nnue");
        while (true) {
            {
                std::lock_guard lock(mutex);
                if (int(puzzles.size()) >= target) return;
            }
            const uint64_t g = nextGame++;
            std::mt19937_64 rng(seed * 1000003ULL + g);
            auto pick = [&] { return kPlayers[std::uniform_int_distribution<std::size_t>(0, kPlayers.size() - 1)(rng)]; };
            auto white = createEngine(pick()), black = createEngine(pick());
            white->newGame();
            black->newGame();
            SearchLimits play;
            play.movetimeMs = movetimeMs;
            Position pos = randomOpening(rng, 6);
            std::vector<Position> positions{pos};
            std::vector<Move> moves;
            for (int ply = 0; ply < 200 && gameStatus(pos).result == GameResult::ONGOING; ++ply) {
                Engine& side = pos.sideToMove() == WHITE ? *white : *black;
                const Move m = side.search(pos, play, nullptr);
                pos.makeMove(m);
                pos = Position(pos.fen());
                moves.push_back(m);
                positions.push_back(pos);
            }

            // Evaluación rápida de cada posición desde el bando al turno; candidatas: el rival acaba de
            // pasar de una posición igualada (≤ 60 % para el que resuelve) a una perdida (≥ 80 %)
            judge->newGame();
            std::vector<int> scores(positions.size(), 0);
            for (std::size_t i = 0; i < positions.size(); ++i)
                if (gameStatus(positions[i]).result == GameResult::ONGOING)
                    scores[i] = searchNodes(*judge, positions[i], opt.scanNodes).score;
            for (std::size_t i = 10; i < positions.size(); ++i) {
                if (gameStatus(positions[i]).result != GameResult::ONGOING) continue;
                if (winPercent(scores[i]) < 80 || winPercent(-scores[i - 1]) > 60) continue;
                Puzzle p;
                judge->newGame();
                if (!buildPuzzle(*judge, positions[i - 1], moves[i - 1], opt, p)) continue;
                const std::string key = p.fen.substr(0, p.fen.rfind(' ', p.fen.rfind(' ') - 1));
                std::lock_guard lock(mutex);
                if (int(puzzles.size()) >= target || !seen.insert(key).second) continue;
                puzzles.push_back(p);
            }
            std::lock_guard lock(mutex);
            std::cout << "\r" << ++games << " partidas, " << puzzles.size() << " problemas" << std::flush;
        }
    };
    std::vector<std::thread> pool;
    for (int i = 0; i < threads; ++i) pool.emplace_back(worker);
    for (auto& t : pool) t.join();
    std::cout << "\n";

    // Orden estable por dificultad para que el fichero se lea bien y los cambios se vean en git
    std::sort(puzzles.begin(), puzzles.end(), [](const Puzzle& a, const Puzzle& b) {
        return a.rating != b.rating ? a.rating < b.rating : a.fen < b.fen;
    });
    std::ofstream out(outPath);
    out << "{\n  \"count\": " << puzzles.size() << ",\n  \"puzzles\": [\n";
    std::map<std::string, int> themeCount;
    for (std::size_t i = 0; i < puzzles.size(); ++i) {
        const Puzzle& p = puzzles[i];
        out << "    {\"id\": " << i + 1 << ", \"fen\": \"" << p.fen << "\", \"moves\": [";
        for (std::size_t k = 0; k < p.moves.size(); ++k) out << (k ? ", " : "") << '"' << p.moves[k] << '"';
        out << "], \"rating\": " << p.rating << ", \"themes\": [";
        for (std::size_t k = 0; k < p.themes.size(); ++k) {
            out << (k ? ", " : "") << '"' << p.themes[k] << '"';
            ++themeCount[p.themes[k]];
        }
        out << "]}" << (i + 1 < puzzles.size() ? "," : "") << "\n";
    }
    out << "  ]\n}\n";
    std::cout << puzzles.size() << " problemas en " << outPath << "\n";
    for (const auto& [theme, n] : themeCount) std::cout << "  " << theme << ": " << n << "\n";
    return 0;
}

}  // namespace chess
