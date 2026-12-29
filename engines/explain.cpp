#include "engines/explain.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <functional>
#include <iterator>
#include <limits>
#include <random>
#include <vector>

#include "core/movegen.h"
#include "engines/eval_classic.h"
#include "engines/evolved.h"
#include "nn/nnue.h"
#include "nn/resnet.h"

namespace chess::explain {

namespace {

constexpr int kMate = 30000;

std::string jsonString(const std::string& s) {
    std::string out = "\"";
    for (char c : s) {
        if (c == '"' || c == '\\') out += '\\';
        out += c;
    }
    return out + "\"";
}

std::string num(double v, int decimals = 3) {
    char buf[32];
    std::snprintf(buf, sizeof buf, "%.*f", decimals, v);
    return buf;
}

// ------------------------------------------------------------------ Alfa-beta

struct Candidate {
    Move move;
    int score;  // evaluación estática tras la jugada, desde quien la juega
};

// Las `width` jugadas más prometedoras de la posición, mejor primero
std::vector<Candidate> candidates(Position& pos, int width) {
    MoveList moves;
    generateLegal(pos, moves);
    std::vector<Candidate> out;
    for (Move m : moves) {
        pos.makeMove(m);
        out.push_back({m, -eval::evaluate(pos)});
        pos.unmakeMove(m);
    }
    std::stable_sort(out.begin(), out.end(), [](const Candidate& a, const Candidate& b) { return a.score > b.score; });
    if (int(out.size()) > width) out.resize(width);
    return out;
}

// Valor de una posición sin jugadas (mate o ahogado) o de una hoja, desde el bando de la raíz
int leafValue(Position& pos, Color root, bool& terminal) {
    MoveList moves;
    generateLegal(pos, moves);
    terminal = moves.empty();
    if (terminal) {
        if (!pos.inCheck()) return 0;
        return pos.sideToMove() == root ? -kMate : kMate;
    }
    const int v = eval::evaluate(pos);
    return pos.sideToMove() == root ? v : -v;
}

int plainMinimax(Position& pos, int depth, int width, Color root, int& nodes) {
    ++nodes;
    bool terminal = false;
    const int leaf = leafValue(pos, root, terminal);
    if (depth == 0 || terminal) return leaf;
    const bool maximizing = pos.sideToMove() == root;
    int best = maximizing ? std::numeric_limits<int>::min() : std::numeric_limits<int>::max();
    for (const Candidate& c : candidates(pos, width)) {
        pos.makeMove(c.move);
        const int v = plainMinimax(pos, depth - 1, width, root, nodes);
        pos.unmakeMove(c.move);
        best = maximizing ? std::max(best, v) : std::min(best, v);
    }
    return best;
}

struct TreeNode {
    int id, parent, depth;
    std::string san;
    int alpha = 0, beta = 0, value = 0;  // ventana (α, β) con la que se entra al nodo y su valor final
    int visit = -1;   // paso en el que se visita (o en el que se poda)
    bool pruned = false;
    bool leaf = false;
    bool best = false;
};

struct AlphaBetaTracer {
    Color root;
    int width;
    bool goodOrdering;
    std::vector<TreeNode> nodes;
    int step = 0;
    int visited = 0;
    bool prune = true;  // false: minimax puro, se visitan todos los nodos

    int search(Position& pos, int depth, int alpha, int beta, int self) {
        ++visited;
        nodes[self].visit = step++;
        nodes[self].alpha = alpha;
        nodes[self].beta = beta;
        bool terminal = false;
        const int leaf = leafValue(pos, root, terminal);
        if (depth == 0 || terminal) {
            nodes[self].leaf = true;
            return nodes[self].value = leaf;
        }
        auto list = candidates(pos, width);
        if (!goodOrdering) std::reverse(list.begin(), list.end());
        // Se crean todos los hijos para poder dibujar también los podados
        std::vector<int> children;
        for (const Candidate& c : list) {
            children.push_back(int(nodes.size()));
            nodes.push_back({int(nodes.size()), self, nodes[self].depth + 1, pos.toSan(c.move)});
        }
        const bool maximizing = pos.sideToMove() == root;
        int best = maximizing ? std::numeric_limits<int>::min() : std::numeric_limits<int>::max();
        int bestChild = -1;
        for (std::size_t i = 0; i < list.size(); ++i) {
            pos.makeMove(list[i].move);
            const int v = search(pos, depth - 1, alpha, beta, children[i]);
            pos.unmakeMove(list[i].move);
            if (maximizing ? v > best : v < best) {
                best = v;
                bestChild = children[i];
            }
            if (maximizing) alpha = std::max(alpha, v);
            else beta = std::min(beta, v);
            if (prune && alpha >= beta) {
                // Corte: el resto de hermanos no puede cambiar el resultado
                for (std::size_t j = i + 1; j < list.size(); ++j) {
                    nodes[children[j]].pruned = true;
                    nodes[children[j]].visit = step;
                }
                ++step;
                break;
            }
        }
        if (bestChild >= 0) nodes[bestChild].best = true;
        return nodes[self].value = best;
    }
};

// ------------------------------------------------------------------ MCTS

struct MctsNode {
    int parent = -1;
    Move move;
    std::string san;
    std::vector<int> children;
    bool expanded = false;
    int terminal = 0;  // 0 no; 1 gana quien movió aquí; 2 tablas
    int visits = 0;
    double value = 0;  // suma de resultados desde quien movió aquí
};

double toProbability(int cp) { return 1.0 / (1.0 + std::exp(-cp / 400.0)); }

}  // namespace

static std::string treeJson(const AlphaBetaTracer& tracer, int depth, int width, int value, int minimaxNodes, int otherNodes) {
    std::string out = "{\"depth\":" + std::to_string(depth) + ",\"width\":" + std::to_string(width) +
                      ",\"value\":" + std::to_string(value) + ",\"steps\":" + std::to_string(tracer.step) +
                      ",\"minimaxNodes\":" + std::to_string(minimaxNodes) +
                      ",\"alphaBetaNodes\":" + std::to_string(tracer.visited) +
                      ",\"otherOrderNodes\":" + std::to_string(otherNodes) + ",\"nodes\":[";
    for (std::size_t i = 0; i < tracer.nodes.size(); ++i) {
        const TreeNode& n = tracer.nodes[i];
        if (i) out += ',';
        out += "{\"id\":" + std::to_string(n.id) + ",\"parent\":" + std::to_string(n.parent) +
               ",\"depth\":" + std::to_string(n.depth) + ",\"san\":" + jsonString(n.san) +
               ",\"alpha\":" + std::to_string(n.alpha) + ",\"beta\":" + std::to_string(n.beta) +
               ",\"value\":" + std::to_string(n.value) + ",\"visit\":" + std::to_string(n.visit) +
               ",\"pruned\":" + (n.pruned ? "true" : "false") + ",\"leaf\":" + (n.leaf ? "true" : "false") +
               ",\"best\":" + (n.best ? "true" : "false") + "}";
    }
    return out + "]}";
}

std::string alphaBeta(Position& pos, int depth, int width, bool goodOrdering, AlphaBetaCounts* counts) {
    depth = std::clamp(depth, 1, 4);
    width = std::clamp(width, 2, 5);
    const Color root = pos.sideToMove();

    AlphaBetaTracer tracer{root, width, goodOrdering, {}, 0, 0};
    tracer.nodes.push_back({0, -1, 0, ""});
    const int value = tracer.search(pos, depth, -kMate - 1, kMate + 1, 0);
    // La variante principal: seguir los hijos marcados como mejores desde la raíz
    int minimaxNodes = 0;
    const int mmValue = plainMinimax(pos, depth, width, root, minimaxNodes);
    // Para el contador de "buen orden" frente a "mal orden" se repite con el orden contrario
    AlphaBetaTracer other{root, width, !goodOrdering, {{0, -1, 0, ""}}, 0, 0};
    other.search(pos, depth, -kMate - 1, kMate + 1, 0);

    if (counts) {
        counts->minimaxNodes = minimaxNodes;
        counts->alphaBetaNodes = tracer.visited;
        counts->rootValue = value;
        counts->minimaxValue = mmValue;
    }

    return treeJson(tracer, depth, width, value, minimaxNodes, other.visited);
}

std::string mcts(Position& rootPos, int iterations, unsigned seed) {
    iterations = std::clamp(iterations, 1, 20000);
    std::mt19937 rng(seed);
    std::vector<MctsNode> tree(1);
    const Color rootSide = rootPos.sideToMove();
    const int snapshotsAt[] = {1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000};

    auto expand = [&](Position& pos, int idx) {
        MctsNode& node = tree[idx];
        node.expanded = true;
        MoveList moves;
        generateLegal(pos, moves);
        for (Move m : moves) {
            MctsNode child;
            child.parent = idx;
            child.move = m;
            child.san = pos.toSan(m);
            tree.push_back(child);
            tree[idx].children.push_back(int(tree.size()) - 1);
        }
    };
    auto ucb = [&](const MctsNode& parent, const MctsNode& child) {
        if (child.visits == 0) return 1e9;
        return child.value / child.visits + 1.0 * std::sqrt(std::log(double(parent.visits)) / child.visits);
    };

    std::string snaps = "[";
    bool firstSnap = true;
    std::size_t nextSnap = 0;
    for (int it = 1; it <= iterations; ++it) {
        Position pos = rootPos;
        int idx = 0;
        std::vector<std::string> path, rollout;
        // 1. Selección: bajar por el hijo con mayor UCB mientras el nodo esté expandido
        while (tree[idx].expanded && !tree[idx].children.empty() && !tree[idx].terminal) {
            int best = tree[idx].children[0];
            for (int c : tree[idx].children)
                if (ucb(tree[idx], tree[c]) > ucb(tree[idx], tree[best])) best = c;
            idx = best;
            pos.makeMove(tree[idx].move);
            path.push_back(tree[idx].san);
        }
        // 2. Expansión
        std::string expandedSan;
        MoveList moves;
        generateLegal(pos, moves);
        if (moves.empty()) {
            tree[idx].terminal = pos.inCheck() ? 1 : 2;
        } else if (!tree[idx].expanded) {
            expand(pos, idx);
            const int pick = tree[idx].children[std::uniform_int_distribution<std::size_t>(0, tree[idx].children.size() - 1)(rng)];
            idx = pick;
            pos.makeMove(tree[idx].move);
            expandedSan = tree[idx].san;
        }
        // 3. Simulación: dos medias jugadas semialeatorias y evaluación estática
        const Color mover = ~pos.sideToMove();
        double result;
        if (tree[idx].terminal == 1) result = 1.0;
        else if (tree[idx].terminal == 2) result = 0.5;
        else {
            result = -1;
            for (int ply = 0; ply < 2; ++ply) {
                MoveList ms;
                generateLegal(pos, ms);
                if (ms.empty()) {
                    result = pos.inCheck() ? (pos.sideToMove() == mover ? 0.0 : 1.0) : 0.5;
                    break;
                }
                const Move m = ms[std::uniform_int_distribution<std::size_t>(0, ms.size() - 1)(rng)];
                rollout.push_back(pos.toSan(m));
                pos.makeMove(m);
            }
            if (result < 0) {
                const double p = toProbability(eval::evaluate(pos));
                result = pos.sideToMove() == mover ? p : 1.0 - p;
            }
        }
        // 4. Retropropagación: el resultado cambia de signo en cada nivel
        const double leafResult = result;
        for (int n = idx; n >= 0; n = tree[n].parent) {
            tree[n].visits++;
            tree[n].value += result;
            result = 1.0 - result;
        }

        if (nextSnap < std::size(snapshotsAt) && (it == snapshotsAt[nextSnap] || it == iterations)) {
            while (nextSnap < std::size(snapshotsAt) && snapshotsAt[nextSnap] <= it) ++nextSnap;
            // Hijos de la raíz ordenados por visitas
            std::vector<int> kids = tree[0].children;
            std::sort(kids.begin(), kids.end(), [&](int a, int b) { return tree[a].visits > tree[b].visits; });
            auto nodeJson = [&](int c, const MctsNode& parent) {
                const MctsNode& n = tree[c];
                const double q = n.visits ? n.value / n.visits : 0.0;
                return "{\"san\":" + jsonString(n.san) + ",\"uci\":" + jsonString(rootPos.toUci(n.move)) + ",\"visits\":" + std::to_string(n.visits) + ",\"q\":" + num(q) +
                       ",\"ucb\":" + (n.visits ? num(ucb(parent, n)) : std::string("null"));
            };
            std::string children = "[";
            for (std::size_t i = 0; i < kids.size() && i < 12; ++i) {
                if (i) children += ',';
                children += nodeJson(kids[i], tree[0]);
                std::vector<int> grand = tree[kids[i]].children;
                std::sort(grand.begin(), grand.end(), [&](int a, int b) {
                    if (tree[a].visits != tree[b].visits) return tree[a].visits > tree[b].visits;
                    return tree[a].value > tree[b].value;  // a igualdad de visitas, la de mejor resultado
                });
                children += ",\"children\":[";
                for (std::size_t j = 0; j < grand.size() && j < 5 && tree[grand[j]].visits > 0; ++j) {
                    if (j) children += ',';
                    children += nodeJson(grand[j], tree[kids[i]]) + "}";
                }
                children += "]}";
            }
            children += "]";
            auto list = [&](const std::vector<std::string>& v) {
                std::string s = "[";
                for (std::size_t i = 0; i < v.size(); ++i) s += (i ? "," : "") + jsonString(v[i]);
                return s + "]";
            };
            snaps += std::string(firstSnap ? "" : ",") + "{\"iteration\":" + std::to_string(it) +
                     ",\"nodes\":" + std::to_string(tree.size()) + ",\"children\":" + children +
                     ",\"last\":{\"path\":" + list(path) + ",\"expanded\":" + jsonString(expandedSan) +
                     ",\"rollout\":" + list(rollout) + ",\"result\":" + num(leafResult) + "}}";
            firstSnap = false;
        }
    }
    return "{\"side\":\"" + std::string(rootSide == WHITE ? "white" : "black") + "\",\"snapshots\":" + snaps + "]}";
}

std::string nnue(const Position& pos) {
    const nnue::Network& net = *nnue::defaultNetwork();
    nnue::Accumulator acc;
    nnue::refresh(net, pos, acc);
    const Color stm = pos.sideToMove();
    const int sign = stm == WHITE ? 1 : -1;
    const int total = nnue::evaluate(net, acc, stm);

    // Aportación de cada pieza (salvo los reyes): cuánto cambia la evaluación al quitarla
    std::string pieces = "[";
    bool first = true;
    for (int sq = 0; sq < 64; ++sq) {
        const Piece p = pos.pieceOn(sq);
        if (p == NO_PIECE || typeOf(p) == KING) continue;
        nnue::Accumulator without = acc;
        nnue::removePiece(net, without, p, sq);
        const int delta = total - nnue::evaluate(net, without, stm);
        pieces += std::string(first ? "" : ",") + "{\"sq\":" + std::to_string(sq) + ",\"delta\":" + std::to_string(delta * sign) + "}";
        first = false;
    }
    pieces += "]";

    // Activaciones tras la SCReLU (recorte a [0, QA], al cuadrado), normalizadas a [0, 1]
    auto activations = [&](Color c) {
        std::string s = "[";
        for (int i = 0; i < nnue::kHidden; ++i) {
            const double x = std::clamp(int(acc.values[c][i]), 0, nnue::QA) / double(nnue::QA);
            s += (i ? "," : "") + num(x * x, 2);
        }
        return s + "]";
    };
    return "{\"eval\":" + std::to_string(total * sign) + ",\"pieces\":" + pieces + ",\"white\":" + activations(WHITE) +
           ",\"black\":" + activations(BLACK) + "}";
}

std::string policy(const Position& pos, int top) {
    resnet::Evaluator evaluator(*resnet::defaultNetwork());
    resnet::Output out;
    evaluator.evaluate(pos, out);
    MoveList moves;
    generateLegal(pos, moves);
    const Color stm = pos.sideToMove();
    std::vector<std::pair<double, Move>> probs;
    double maxLogit = -1e30;
    for (Move m : moves) maxLogit = std::max(maxLogit, double(out.policy[resnet::policyIndex(stm, m)]));
    double sum = 0;
    for (Move m : moves) {
        const double e = std::exp(out.policy[resnet::policyIndex(stm, m)] - maxLogit);
        probs.push_back({e, m});
        sum += e;
    }
    std::sort(probs.begin(), probs.end(), [](const auto& a, const auto& b) { return a.first > b.first; });
    std::string list = "[";
    for (std::size_t i = 0; i < probs.size() && int(i) < top; ++i) {
        list += std::string(i ? "," : "") + "{\"uci\":" + jsonString(pos.toUci(probs[i].second)) +
                ",\"san\":" + jsonString(pos.toSan(probs[i].second)) + ",\"p\":" + num(probs[i].first / sum, 4) + "}";
    }
    list += "]";
    // Valor en [-1, 1] desde el bando al turno → probabilidad de ganar de las blancas
    const double whiteValue = stm == WHITE ? out.value : -out.value;
    return "{\"legal\":" + std::to_string(moves.size()) + ",\"moves\":" + list + ",\"value\":" + num(whiteValue) + "}";
}


std::string minimaxTree(Position& pos, int depth, int width) {
    depth = std::clamp(depth, 1, 3);
    width = std::clamp(width, 2, 4);
    AlphaBetaTracer tracer{pos.sideToMove(), width, true, {{0, -1, 0, ""}}, 0, 0, false};
    const int value = tracer.search(pos, depth, -kMate - 1, kMate + 1, 0);
    return treeJson(tracer, depth, width, value, tracer.visited, tracer.visited);
}

std::string greedy(Position& pos) {
    const Color us = pos.sideToMove();
    auto balance = [&](const Position& p) { return eval::material(p, us) - eval::material(p, ~us); };
    const int before = balance(pos);
    struct Row {
        Move move;
        std::string san, uci;
        int score = 0;  // lo que ve el codicioso: material tras su jugada (o mate)
        bool mate = false;
        char captured = 0;
        std::string reply;  // la mejor respuesta del rival por material
        int net = 0;        // material tras esa respuesta
        bool matedAfter = false;
    };
    std::vector<Row> rows;
    MoveList moves;
    generateLegal(pos, moves);
    for (Move m : moves) {
        Row r;
        r.move = m;
        r.san = pos.toSan(m);
        r.uci = pos.toUci(m);
        const Piece victim = pos.pieceOn(m.to());
        if (victim != NO_PIECE) r.captured = "pnbrqk"[typeOf(victim)];
        else if (m.isEnPassant()) r.captured = 'p';
        pos.makeMove(m);
        MoveList replies;
        generateLegal(pos, replies);
        if (replies.empty()) {
            r.mate = pos.inCheck();
            r.score = r.mate ? kMate : 0;
            r.net = r.score;
        } else {
            r.score = balance(pos);
            // El rival responde con la jugada que más material le deja (y da mate si puede)
            int worst = std::numeric_limits<int>::max();
            for (Move reply : replies) {
                const std::string san = pos.toSan(reply);
                pos.makeMove(reply);
                MoveList ours;
                generateLegal(pos, ours);
                const bool mated = ours.empty() && pos.inCheck();
                const int v = mated ? -kMate : balance(pos);
                pos.unmakeMove(reply);
                if (v < worst) {
                    worst = v;
                    r.reply = san;
                    r.matedAfter = mated;
                }
            }
            r.net = worst;
        }
        pos.unmakeMove(m);
        rows.push_back(r);
    }
    std::stable_sort(rows.begin(), rows.end(), [](const Row& a, const Row& b) { return a.score > b.score; });
    int ties = 0;
    for (const Row& r : rows) ties += r.score == rows.front().score;

    std::string out = "{\"before\":" + std::to_string(before) + ",\"legal\":" + std::to_string(rows.size()) +
                      ",\"ties\":" + std::to_string(ties) + ",\"moves\":[";
    for (std::size_t i = 0; i < rows.size(); ++i) {
        const Row& r = rows[i];
        out += std::string(i ? "," : "") + "{\"san\":" + jsonString(r.san) + ",\"uci\":" + jsonString(r.uci) +
               ",\"score\":" + std::to_string(r.score) + ",\"mate\":" + (r.mate ? "true" : "false") +
               ",\"captured\":" + (r.captured ? jsonString(std::string(1, r.captured)) : std::string("null")) +
               ",\"reply\":" + (r.reply.empty() ? std::string("null") : jsonString(r.reply)) +
               ",\"net\":" + std::to_string(r.net) + ",\"matedAfter\":" + (r.matedAfter ? "true" : "false") + "}";
    }
    return out + "]}";
}

std::string evolvedTerms(const Position& pos) {
    const evolved::Genome& g = evolved::defaultGenome();
    evolved::Terms terms;
    evolved::evaluateTerms(pos, g, terms);
    static const char* kNames[evolved::kNumTerms] = {"material", "pst", "pawns", "rooks", "mobility", "bishopPair", "king", "tempo"};
    const Color us = pos.sideToMove();
    const double p = terms.phase / double(evolved::kMaxPhase);
    std::string list = "[";
    for (int t = 0; t < evolved::kNumTerms; ++t) {
        // Aportación neta interpolada, desde las blancas
        const int mg = terms.mg[WHITE][t] - terms.mg[BLACK][t];
        const int eg = terms.eg[WHITE][t] - terms.eg[BLACK][t];
        list += std::string(t ? "," : "") + "{\"id\":\"" + kNames[t] + "\",\"white\":" + num(terms.mg[WHITE][t] * p + terms.eg[WHITE][t] * (1 - p), 1) +
                ",\"black\":" + num(terms.mg[BLACK][t] * p + terms.eg[BLACK][t] * (1 - p), 1) + ",\"value\":" + num(mg * p + eg * (1 - p), 1) + "}";
    }
    list += "]";
    // Material evolucionado frente al escrito a mano (medio juego y final)
    auto weights = [&](bool evolvedSet) {
        std::string s = "[";
        for (int pt = PAWN; pt <= QUEEN; ++pt) {
            const int mg = evolvedSet ? g[evolved::PAWN_MG + 2 * pt] : eval::kMaterialMg[pt];
            const int eg = evolvedSet ? g[evolved::PAWN_EG + 2 * pt] : eval::kMaterialEg[pt];
            s += std::string(pt ? "," : "") + "{\"piece\":\"" + "pnbrq"[pt] + "\",\"mg\":" + std::to_string(mg) + ",\"eg\":" + std::to_string(eg) + "}";
        }
        return s + "]";
    };
    const int score = evolved::evaluate(pos, g);
    return "{\"eval\":" + std::to_string(us == WHITE ? score : -score) + ",\"phase\":" + std::to_string(terms.phase) +
           ",\"terms\":" + list + ",\"evolved\":" + weights(true) + ",\"classic\":" + weights(false) + "}";
}


// ------------------------------------------------------------------ Números de prueba

namespace {

constexpr uint32_t kPnInf = 1u << 28;

struct PnNode {
    int parent = -1;
    Move move;
    std::string san;
    int depth = 0;  // par: le toca al que intenta dar mate (nodo O); impar: defiende (nodo Y)
    std::vector<int> children;
    bool expanded = false;
    uint32_t pn = 1, dn = 1;
};

uint32_t capAdd(uint32_t a, uint32_t b) { return std::min<uint32_t>(kPnInf, a + b); }

}  // namespace

std::string pns(Position& rootPos, int maxNodes, int maxDepth) {
    maxNodes = std::clamp(maxNodes, 10, 200000);
    maxDepth = std::clamp(maxDepth, 1, 11);
    std::vector<PnNode> tree(1);

    // Números iniciales de una hoja según lo que hay en la posición
    auto initLeaf = [&](Position& pos, PnNode& n) {
        MoveList moves;
        generateLegal(pos, moves);
        const bool orNode = n.depth % 2 == 0;
        if (moves.empty()) {
            const bool attackerWins = pos.inCheck() && !orNode;  // el defensor no tiene jugadas y está en jaque
            n.pn = attackerWins ? 0 : kPnInf;
            n.dn = attackerWins ? kPnInf : 0;
        } else if (n.depth >= maxDepth) {
            n.pn = kPnInf;  // más allá del horizonte no se demuestra nada
            n.dn = 0;
        } else {
            n.pn = orNode ? 1 : uint32_t(moves.size());
            n.dn = orNode ? uint32_t(moves.size()) : 1;
        }
    };
    auto recompute = [&](int idx) {
        PnNode& n = tree[idx];
        const bool orNode = n.depth % 2 == 0;
        uint32_t pn = orNode ? kPnInf : 0, dn = orNode ? 0 : kPnInf;
        for (int c : n.children) {
            if (orNode) {
                pn = std::min(pn, tree[c].pn);
                dn = capAdd(dn, tree[c].dn);
            } else {
                pn = capAdd(pn, tree[c].pn);
                dn = std::min(dn, tree[c].dn);
            }
        }
        n.pn = pn;
        n.dn = dn;
    };
    initLeaf(rootPos, tree[0]);

    const int snapshotsAt[] = {1, 2, 3, 4, 6, 8, 12, 20, 35, 60, 100, 200, 400, 800, 1600, 3200, 6400, 12800, 25600, 51200};
    std::size_t nextSnap = 0;
    std::string snaps = "[";
    bool firstSnap = true;
    int iteration = 0;
    int lastSnap = -1;

    auto nodeJson = [&](int c) {
        const PnNode& n = tree[c];
        auto v = [](uint32_t x) { return x >= kPnInf ? std::string("null") : std::to_string(x); };
        return "{\"san\":" + jsonString(n.san) + ",\"pn\":" + v(n.pn) + ",\"dn\":" + v(n.dn) +
               ",\"expanded\":" + (n.expanded ? "true" : "false");
    };
    auto snapshot = [&](const std::vector<std::string>& path) {
        std::vector<int> kids = tree[0].children;
        std::stable_sort(kids.begin(), kids.end(), [&](int a, int b) { return tree[a].pn < tree[b].pn; });
        std::string children = "[";
        for (std::size_t i = 0; i < kids.size() && i < 6; ++i) {
            children += std::string(i ? "," : "") + nodeJson(kids[i]) + ",\"children\":[";
            std::vector<int> grand = tree[kids[i]].children;
            std::stable_sort(grand.begin(), grand.end(), [&](int a, int b) { return tree[a].dn < tree[b].dn; });
            for (std::size_t j = 0; j < grand.size() && j < 4; ++j) children += std::string(j ? "," : "") + nodeJson(grand[j]) + "}";
            children += "]}";
        }
        children += "]";
        std::string p = "[";
        for (std::size_t i = 0; i < path.size(); ++i) p += (i ? "," : "") + jsonString(path[i]);
        p += "]";
        auto v = [](uint32_t x) { return x >= kPnInf ? std::string("null") : std::to_string(x); };
        snaps += std::string(firstSnap ? "" : ",") + "{\"iteration\":" + std::to_string(iteration) + ",\"nodes\":" +
                 std::to_string(tree.size()) + ",\"pn\":" + v(tree[0].pn) + ",\"dn\":" + v(tree[0].dn) +
                 ",\"path\":" + p + ",\"children\":" + children + "}";
        firstSnap = false;
        lastSnap = iteration;
    };

    std::vector<std::string> lastPath;
    while (tree[0].pn != 0 && tree[0].dn != 0 && int(tree.size()) < maxNodes) {
        ++iteration;
        // 1. Bajar hasta el nodo más prometedor: en O el de menor pn, en Y el de menor dn
        Position pos = rootPos;
        int idx = 0;
        std::vector<std::string> path;
        while (tree[idx].expanded) {
            const bool orNode = tree[idx].depth % 2 == 0;
            int best = tree[idx].children[0];
            for (int c : tree[idx].children)
                if (orNode ? tree[c].pn < tree[best].pn : tree[c].dn < tree[best].dn) best = c;
            idx = best;
            pos.makeMove(tree[idx].move);
            path.push_back(tree[idx].san);
        }
        // 2. Expandirlo: cada hijo recibe sus números iniciales
        MoveList moves;
        generateLegal(pos, moves);
        tree[idx].expanded = true;
        for (Move m : moves) {
            PnNode child;
            child.parent = idx;
            child.move = m;
            child.san = pos.toSan(m);
            child.depth = tree[idx].depth + 1;
            pos.makeMove(m);
            initLeaf(pos, child);
            pos.unmakeMove(m);
            tree.push_back(child);
            tree[idx].children.push_back(int(tree.size()) - 1);
        }
        // 3. Subir los números hasta la raíz
        for (int n = idx; n >= 0; n = tree[n].parent) recompute(n);
        lastPath = path;
        if (nextSnap < std::size(snapshotsAt) && iteration == snapshotsAt[nextSnap]) {
            ++nextSnap;
            snapshot(path);
        }
    }
    if (lastSnap != iteration) snapshot(lastPath);  // siempre una foto del estado final

    // Línea demostrada: en O el hijo demostrado más corto, en Y la defensa que más aguanta
    std::function<int(int)> proofDepth = [&](int idx) -> int {
        const PnNode& n = tree[idx];
        if (n.children.empty()) return 0;
        const bool orNode = n.depth % 2 == 0;
        int best = orNode ? 1 << 20 : -1;
        for (int c : n.children) {
            if (tree[c].pn != 0) continue;
            const int d = proofDepth(c);
            best = orNode ? std::min(best, d) : std::max(best, d);
        }
        return best + 1;
    };
    std::string line = "[";
    if (tree[0].pn == 0) {
        int idx = 0;
        Position pos = rootPos;
        bool first = true;
        while (!tree[idx].children.empty()) {
            const bool orNode = tree[idx].depth % 2 == 0;
            int pick = -1, pickDepth = orNode ? 1 << 20 : -1;
            for (int c : tree[idx].children) {
                if (tree[c].pn != 0) continue;
                const int d = proofDepth(c);
                if (orNode ? d < pickDepth : d > pickDepth) {
                    pick = c;
                    pickDepth = d;
                }
            }
            if (pick < 0) break;
            line += std::string(first ? "" : ",") + "{\"uci\":" + jsonString(pos.toUci(tree[pick].move)) + ",\"san\":" + jsonString(tree[pick].san) + "}";
            first = false;
            pos.makeMove(tree[pick].move);
            idx = pick;
        }
    }
    line += "]";
    const char* result = tree[0].pn == 0 ? "proven" : tree[0].dn == 0 ? "disproven" : "unknown";
    return "{\"result\":\"" + std::string(result) + "\",\"iterations\":" + std::to_string(iteration) + ",\"nodes\":" +
           std::to_string(tree.size()) + ",\"maxDepth\":" + std::to_string(maxDepth) + ",\"line\":" + line +
           ",\"snapshots\":" + snaps + "]}";
}

// ------------------------------------------------------------------ PUCT (AlphaZero)

namespace {

struct PuNode {
    int parent = -1;
    Move move;
    std::string san;
    float prior = 0;
    int visits = 0;
    double value = 0;  // suma de valores en [-1, 1] desde quien jugó la jugada que lleva aquí
    std::vector<int> children;
    bool expanded = false;
};

constexpr double kCpuct = 2.0;
constexpr double kFpu = 0.25;

}  // namespace

std::string puct(Position& rootPos, int simulations) {
    simulations = std::clamp(simulations, 1, 1000);
    resnet::Evaluator evaluator(*resnet::defaultNetwork());
    resnet::Output out;
    std::vector<PuNode> tree(1);

    // Expande un nodo con la red: prioridades de sus jugadas y valor desde el bando al turno
    auto expand = [&](Position& pos, int idx) -> double {
        MoveList moves;
        generateLegal(pos, moves);
        tree[idx].expanded = true;
        if (moves.empty()) return pos.inCheck() ? -1.0 : 0.0;
        evaluator.evaluate(pos, out);
        const Color stm = pos.sideToMove();
        double maxLogit = -1e30, sum = 0;
        for (Move m : moves) maxLogit = std::max(maxLogit, double(out.policy[resnet::policyIndex(stm, m)]));
        std::vector<double> e;
        for (Move m : moves) {
            e.push_back(std::exp(out.policy[resnet::policyIndex(stm, m)] - maxLogit));
            sum += e.back();
        }
        const double value = out.value;
        for (std::size_t i = 0; i < moves.size(); ++i) {
            PuNode child;
            child.parent = idx;
            child.move = moves[i];
            child.san = pos.toSan(moves[i]);
            child.prior = float(e[i] / sum);
            tree.push_back(child);
            tree[idx].children.push_back(int(tree.size()) - 1);
        }
        return value;
    };
    auto qOf = [&](int c) { return tree[c].visits ? tree[c].value / tree[c].visits : 0.0; };
    // Q de un hijo para quien elige; los no visitados heredan el valor del padre menos una penalización
    auto chooserQ = [&](int c, double parentQ) { return tree[c].visits ? qOf(c) : parentQ - kFpu; };
    auto uOf = [&](int parent, int c) {
        return kCpuct * tree[c].prior * std::sqrt(double(std::max(1, tree[parent].visits))) / (1.0 + tree[c].visits);
    };

    Position start = rootPos;
    const double rootValue = expand(start, 0);
    tree[0].visits = 1;
    tree[0].value = -rootValue;

    const int snapshotsAt[] = {1, 2, 3, 5, 8, 13, 20, 35, 50, 80, 120, 200, 300, 500, 800, 1000};
    std::size_t nextSnap = 0;
    std::string snaps = "[";
    bool firstSnap = true;
    auto snapshot = [&](int sim, const std::vector<std::string>& path, double leafValue) {
        std::vector<int> kids = tree[0].children;
        std::stable_sort(kids.begin(), kids.end(), [&](int a, int b) {
            return tree[a].visits != tree[b].visits ? tree[a].visits > tree[b].visits : tree[a].prior > tree[b].prior;
        });
        const double parentQ = -tree[0].value / tree[0].visits;
        std::string children = "[";
        for (std::size_t i = 0; i < kids.size() && i < 8; ++i) {
            const int c = kids[i];
            children += std::string(i ? "," : "") + "{\"san\":" + jsonString(tree[c].san) + ",\"uci\":" + jsonString(rootPos.toUci(tree[c].move)) +
                        ",\"prior\":" + num(tree[c].prior, 4) + ",\"visits\":" + std::to_string(tree[c].visits) +
                        ",\"q\":" + num(chooserQ(c, parentQ)) + ",\"u\":" + num(uOf(0, c)) + "}";
        }
        children += "]";
        std::string p = "[";
        for (std::size_t i = 0; i < path.size(); ++i) p += (i ? "," : "") + jsonString(path[i]);
        p += "]";
        snaps += std::string(firstSnap ? "" : ",") + "{\"simulation\":" + std::to_string(sim) + ",\"nodes\":" + std::to_string(tree.size()) +
                 ",\"path\":" + p + ",\"leafValue\":" + num(leafValue) + ",\"children\":" + children + "}";
        firstSnap = false;
    };

    for (int sim = 1; sim <= simulations && !tree[0].children.empty(); ++sim) {
        Position pos = rootPos;
        int idx = 0;
        std::vector<std::string> path;
        // Selección por PUCT: Q + U
        while (tree[idx].expanded && !tree[idx].children.empty()) {
            const double parentQ = -tree[idx].value / std::max(1, tree[idx].visits);
            int best = tree[idx].children[0];
            double bestScore = -1e30;
            for (int c : tree[idx].children) {
                const double score = chooserQ(c, parentQ) + uOf(idx, c);
                if (score > bestScore) {
                    bestScore = score;
                    best = c;
                }
            }
            idx = best;
            pos.makeMove(tree[idx].move);
            path.push_back(tree[idx].san);
        }
        // La red sustituye a la simulación: valor de la hoja desde el bando al turno
        double v;
        if (tree[idx].expanded) {
            MoveList moves;
            generateLegal(pos, moves);
            v = pos.inCheck() ? -1.0 : 0.0;
        } else {
            v = expand(pos, idx);
        }
        const double leafValue = v;
        for (int n = idx; n >= 0; n = tree[n].parent) {
            tree[n].visits++;
            tree[n].value += -v;  // desde quien jugó hacia este nodo
            v = -v;
        }
        if (nextSnap < std::size(snapshotsAt) && (sim == snapshotsAt[nextSnap] || sim == simulations)) {
            while (nextSnap < std::size(snapshotsAt) && snapshotsAt[nextSnap] <= sim) ++nextSnap;
            snapshot(sim, path, leafValue);
        }
    }
    const Color stm = rootPos.sideToMove();
    return "{\"side\":\"" + std::string(stm == WHITE ? "white" : "black") + "\",\"value\":" + num(rootValue) +
           ",\"legal\":" + std::to_string(tree[0].children.size()) + ",\"cpuct\":" + num(kCpuct, 1) + ",\"snapshots\":" + snaps + "]}";
}

}  // namespace chess::explain
