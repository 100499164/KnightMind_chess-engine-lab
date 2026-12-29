// Interfaz WebAssembly (embind) entre el núcleo C++ y la web.
//
//  - Game: reglas de la partida, se usa en el hilo principal (jugadas legales, SAN, fin de partida).
//  - Searcher: motores, se usa dentro de un Web Worker porque la búsqueda bloquea.
//
// Se compila dos veces: el módulo completo (chess.wasm, para el worker) y, con CHESS_RULES_ONLY, un
// módulo ligero solo con las reglas (chess_rules.wasm) para que el hilo principal no tenga que
// descargar ni compilar los motores y sus redes.
//
// Los datos estructurados se devuelven como JSON para mantener la interfaz pequeña.
#include <emscripten/bind.h>

#include <map>
#include <memory>
#include <sstream>
#include <string>
#include <vector>

#include "core/game.h"
#include "core/movegen.h"
#include "core/position.h"
#ifndef CHESS_RULES_ONLY
#include "engines/engine.h"
#include "engines/analysis.h"
#include "engines/explain.h"
#endif

using namespace chess;

namespace {

std::string jsonString(const std::string& s) {
    std::string out = "\"";
    for (char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            default: out += c;
        }
    }
    return out + "\"";
}

const char* resultCode(GameResult r) {
    switch (r) {
        case GameResult::WHITE_WINS: return "white";
        case GameResult::BLACK_WINS: return "black";
        case GameResult::DRAW: return "draw";
        default: return "ongoing";
    }
}

const char* reasonCode(GameEndReason r) {
    switch (r) {
        case GameEndReason::CHECKMATE: return "checkmate";
        case GameEndReason::STALEMATE: return "stalemate";
        case GameEndReason::THREEFOLD_REPETITION: return "repetition";
        case GameEndReason::FIFTY_MOVES: return "fifty";
        case GameEndReason::INSUFFICIENT_MATERIAL: return "material";
        default: return "";
    }
}

#ifndef CHESS_RULES_ONLY
// Reconstruye una posición a partir de la FEN inicial y la lista de jugadas UCI separadas por espacios.
// Se reproduce la partida entera para que la detección de repeticiones funcione.
bool replay(Position& pos, const std::string& startFen, const std::string& moves) {
    if (!pos.setFen(startFen)) return false;
    std::istringstream ss(moves);
    std::string uci;
    while (ss >> uci) {
        const Move m = pos.parseUci(uci);
        if (!m) return false;
        pos.makeMove(m);
    }
    return true;
}
#endif

}  // namespace

class Game {
public:
    Game() { initTables(); }

    bool load(const std::string& fen) {
        Position p;
        if (!p.setFen(fen)) return false;
        pos_ = p;
        startFen_ = fen;
        moves_.clear();
        return true;
    }

    std::string fen() const { return pos_.fen(); }
    std::string startFen() const { return startFen_; }
    int turn() const { return pos_.sideToMove(); }
    bool inCheck() const { return pos_.inCheck(); }
    int moveCount() const { return int(moves_.size()); }

    std::string movesUci() const {
        std::string out;
        Position p;
        p.setFen(startFen_);
        for (Move m : moves_) {
            out += (out.empty() ? "" : " ") + p.toUci(m);
            p.makeMove(m);
        }
        return out;
    }

    // [{"uci":"e2e4","san":"e4","from":12,"to":28,"promo":"","capture":false}, ...]
    // En Chess960 el enroque va del rey a la torre (to = casilla de la torre), como se arrastra en el tablero.
    std::string legalMoves() const {
        MoveList moves;
        generateLegal(pos_, moves);
        std::string out = "[";
        for (std::size_t i = 0; i < moves.size(); ++i) {
            const Move m = moves[i];
            if (i) out += ',';
            const int to = pos_.chess960() && m.isCastle() ? stringToSquare(pos_.toUci(m).substr(2)) : m.to();
            out += "{\"uci\":" + jsonString(pos_.toUci(m)) + ",\"san\":" + jsonString(pos_.toSan(m)) +
                   ",\"from\":" + std::to_string(m.from()) + ",\"to\":" + std::to_string(to) +
                   ",\"promo\":\"" + (m.isPromotion() ? std::string(1, "nbrq"[m.flag() & 3]) : "") +
                   "\",\"capture\":" + (m.isCapture() ? "true" : "false") +
                   ",\"castle\":" + (m.isCastle() ? "true" : "false") +
                   ",\"enPassant\":" + (m.isEnPassant() ? "true" : "false") + "}";
        }
        return out + "]";
    }

    // Devuelve la SAN de la jugada, o "" si es ilegal
    std::string play(const std::string& uci) {
        const Move m = pos_.parseUci(uci);
        if (!m) return "";
        const std::string san = pos_.toSan(m);
        pos_.makeMove(m);
        moves_.push_back(m);
        return san;
    }

    bool undo() {
        if (moves_.empty()) return false;
        pos_.unmakeMove(moves_.back());
        moves_.pop_back();
        return true;
    }

    std::string status() const {
        const GameStatus s = gameStatus(pos_);
        return std::string("{\"result\":\"") + resultCode(s.result) + "\",\"reason\":\"" + reasonCode(s.reason) +
               "\",\"turn\":\"" + (pos_.sideToMove() == WHITE ? "white" : "black") +
               "\",\"inCheck\":" + (pos_.inCheck() ? "true" : "false") + "}";
    }

    // Casilla del rey del bando al turno (para resaltar el jaque)
    int kingSquare() const { return pos_.kingSquare(pos_.sideToMove()); }

    // Convierte una secuencia UCI (desde la posición actual) a SAN; para mostrar variantes
    std::string sanLine(const std::string& ucis) const {
        Position p = pos_;
        std::istringstream ss(ucis);
        std::string uci, out = "[";
        bool first = true;
        while (ss >> uci) {
            const Move m = p.parseUci(uci);
            if (!m) break;
            out += (first ? "" : ",") + jsonString(p.toSan(m));
            first = false;
            p.makeMove(m);
        }
        return out + "]";
    }

private:
    Position pos_;
    std::string startFen_ = kStartFen;
    std::vector<Move> moves_;
};

#ifndef CHESS_RULES_ONLY
class Searcher {
public:
    Searcher() { initTables(); }

    void newGame() {
        for (auto& [id, engine] : engines_) engine->newGame();
    }

    // Devuelve {"best":"e2e4","san":"e4"} o {"error":...}. onInfo recibe JSON por iteración.
    std::string search(const std::string& startFen, const std::string& moves, const std::string& engineId,
                       int movetimeMs, int depth, emscripten::val onInfo) {
        Engine* engine = get(engineId);
        if (!engine) return "{\"error\":\"unknown engine\"}";

        Position pos;
        if (!replay(pos, startFen, moves)) return "{\"error\":\"invalid position\"}";

        SearchLimits limits;
        limits.movetimeMs = movetimeMs;
        limits.depth = depth;

        const Move best = engine->search(pos, limits, [&](const SearchInfo& info) {
            if (onInfo.isUndefined() || onInfo.isNull()) return;
            Position p = pos;
            std::string pvUci = "[", pvSan = "[";
            for (std::size_t i = 0; i < info.pv.size(); ++i) {
                const Move m = info.pv[i];
                if (!m || p.parseUci(p.toUci(m)) != m) break;  // seguridad: la PV debe ser legal
                if (i) {
                    pvUci += ',';
                    pvSan += ',';
                }
                pvUci += jsonString(p.toUci(m));
                pvSan += jsonString(p.toSan(m));
                p.makeMove(m);
            }
            pvUci += ']';
            pvSan += ']';
            const bool mate = isMateScore(info.score);
            std::string json = "{\"depth\":" + std::to_string(info.depth) +
                               ",\"seldepth\":" + std::to_string(info.seldepth) +
                               ",\"score\":" + std::to_string(info.score) +
                               ",\"mate\":" + (mate ? std::to_string(mateInMoves(info.score)) : "null") +
                               ",\"nodes\":" + std::to_string(info.nodes) +
                               ",\"timeMs\":" + std::to_string(info.timeMs) + ",\"pv\":" + pvUci +
                               ",\"pvSan\":" + pvSan + "}";
            onInfo(json);
        });

        if (!best) return "{\"error\":\"no legal moves\"}";
        return "{\"best\":" + jsonString(pos.toUci(best)) + ",\"san\":" + jsonString(pos.toSan(best)) + "}";
    }

    // Mejor y segunda mejor jugada con NNUE (engines/analysis.h), para revisar partidas
    std::string analyze(const std::string& startFen, const std::string& moves, int firstMs, int secondMs) {
        Position pos;
        if (!replay(pos, startFen, moves)) return "{\"error\":\"invalid position\"}";
        return analysis::analyzePosition(*get("nnue"), pos, firstMs, secondMs);
    }

    // Hechos de jugar `played` en la posición; `bestPv` y `replyPv` son listas UCI separadas por espacios
    std::string facts(const std::string& startFen, const std::string& moves, const std::string& played,
                      const std::string& bestPv, const std::string& replyPv) {
        Position pos;
        if (!replay(pos, startFen, moves)) return "{\"error\":\"invalid position\"}";
        const Move m = pos.parseUci(played);
        if (!m) return "{\"error\":\"illegal move\"}";
        const std::vector<Move> best = analysis::parseLine(pos, bestPv);
        pos.makeMove(m);
        const std::vector<Move> reply = analysis::parseLine(pos, replyPv);
        pos.unmakeMove(m);
        return analysis::moveFacts(pos, m, best, reply);
    }

private:
    // Cada motor se crea una vez y se reutiliza (conserva su tabla de transposición entre jugadas)
    Engine* get(const std::string& id) {
        auto it = engines_.find(id);
        if (it != engines_.end()) return it->second.get();
        auto engine = createEngine(id);
        if (!engine) return nullptr;
        return (engines_[id] = std::move(engine)).get();
    }

    std::map<std::string, std::unique_ptr<Engine>> engines_;
};

std::string enginesJson() {
    std::string out = "[";
    bool first = true;
    for (const auto& e : availableEngines()) {
        out += std::string(first ? "" : ",") + "{\"id\":" + jsonString(e.id) + ",\"name\":" + jsonString(e.name) +
               ",\"description\":" + jsonString(e.description) + "}";
        first = false;
    }
    return out + "]";
}

// Explicadores didácticos (engines/explain.h). `kind`: alphabeta (a = profundidad, b = anchura, buen orden
// si b > 0), alphabeta-bad (mismo árbol con el peor orden), minimax (a = profundidad, b = anchura, sin poda),
// mcts (a = iteraciones), nnue, policy (a = top), greedy, evolved, pns (a = nodos, b = medias jugadas) o
// puct (a = simulaciones).
std::string explainJson(const std::string& kind, const std::string& fen, int a, int b) {
    Position pos;
    if (!pos.setFen(fen)) return "{\"error\":\"FEN no válido\"}";
    if (kind == "alphabeta") return explain::alphaBeta(pos, a, b, true);
    if (kind == "alphabeta-bad") return explain::alphaBeta(pos, a, b, false);
    if (kind == "mcts") return explain::mcts(pos, a);
    if (kind == "nnue") return explain::nnue(pos);
    if (kind == "policy") return explain::policy(pos, a);
    if (kind == "minimax") return explain::minimaxTree(pos, a, b);
    if (kind == "greedy") return explain::greedy(pos);
    if (kind == "evolved") return explain::evolvedTerms(pos);
    if (kind == "pns") return explain::pns(pos, a, b);
    if (kind == "puct") return explain::puct(pos, a);
    return "{\"error\":\"explicador desconocido\"}";
}
#endif  // CHESS_RULES_ONLY

EMSCRIPTEN_BINDINGS(chess) {
    emscripten::class_<Game>("Game")
        .constructor<>()
        .function("load", &Game::load)
        .function("fen", &Game::fen)
        .function("startFen", &Game::startFen)
        .function("turn", &Game::turn)
        .function("inCheck", &Game::inCheck)
        .function("moveCount", &Game::moveCount)
        .function("movesUci", &Game::movesUci)
        .function("legalMoves", &Game::legalMoves)
        .function("play", &Game::play)
        .function("undo", &Game::undo)
        .function("status", &Game::status)
        .function("kingSquare", &Game::kingSquare)
        .function("sanLine", &Game::sanLine);

    emscripten::function("chess960Fen", &chess960Fen);

#ifndef CHESS_RULES_ONLY
    emscripten::class_<Searcher>("Searcher")
        .constructor<>()
        .function("newGame", &Searcher::newGame)
        .function("search", &Searcher::search)
        .function("analyze", &Searcher::analyze)
        .function("facts", &Searcher::facts);

    emscripten::function("enginesJson", &enginesJson);
    emscripten::function("explainJson", &explainJson);
#endif
}
