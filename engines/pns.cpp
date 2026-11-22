#include "engines/pns.h"

#include <algorithm>
#include <chrono>

#include "core/movegen.h"

namespace chess {

namespace {

constexpr int kDefaultMovetimeMs = 1000;

uint32_t addSat(uint32_t a, uint32_t b, uint32_t inf) { return std::min(inf, a + b); }

}  // namespace

// Inicializa una hoja recién creada. En los nodos O mueve el atacante; en los Y, el defensor.
void PnsEngine::setLeaf(Position& pos, Node& n, bool orNode, int ply) {
    MoveList moves;
    generateLegal(pos, moves);
    if (moves.empty()) {
        // Mate al defensor: demostrado. Mate al atacante o ahogado: refutado.
        const bool defenderMated = pos.inCheck() && !orNode;
        n.pn = defenderMated ? 0 : kInf;
        n.dn = defenderMated ? kInf : 0;
        return;
    }
    if (pos.isRepetition(1) || pos.isFiftyMoveDraw() || pos.hasInsufficientMaterial() || ply >= kMaxPly) {
        n.pn = kInf;  // tablas (o demasiado lejos): esta rama no demuestra nada
        n.dn = 0;
        return;
    }
    // Inicialización por movilidad: cuantas menos respuestas tenga el defensor, más fácil demostrar
    const uint32_t count = uint32_t(moves.size());
    if (orNode) {
        n.pn = 1;
        n.dn = count;
    } else {
        n.pn = count;
        n.dn = 1;
    }
}

void PnsEngine::expand(Position& pos, int index, int ply) {
    MoveList moves;
    generateLegal(pos, moves);
    const bool childOr = (ply + 1) % 2 == 0;
    const int first = int(nodes_.size());
    for (Move m : moves) {
        Node child;
        child.move = m.raw();
        pos.makeMove(m);
        setLeaf(pos, child, childOr, ply + 1);
        pos.unmakeMove(m);
        nodes_.push_back(child);
    }
    nodes_[index].firstChild = first;
    nodes_[index].numChildren = uint16_t(moves.size());
}

// O: pn = mínimo de los hijos, dn = suma. Y: al revés.
void PnsEngine::update(int index, bool orNode) {
    Node& n = nodes_[index];
    uint32_t minV = kInf, sum = 0;
    for (int i = 0; i < n.numChildren; ++i) {
        const Node& c = nodes_[n.firstChild + i];
        minV = std::min(minV, orNode ? c.pn : c.dn);
        sum = addSat(sum, orNode ? c.dn : c.pn, kInf);
    }
    if (orNode) {
        n.pn = minV;
        n.dn = sum;
    } else {
        n.dn = minV;
        n.pn = sum;
    }
}

// Longitud (en medias jugadas) del mate demostrado: el atacante elige la vía más corta,
// el defensor la que más resiste.
int PnsEngine::proofDepth(int index, bool orNode) const {
    const Node& n = nodes_[index];
    if (n.numChildren == 0) return 0;
    int best = orNode ? 1 << 20 : -1;
    for (int i = 0; i < n.numChildren; ++i) {
        const int c = n.firstChild + i;
        if (nodes_[c].pn != 0) continue;
        const int d = 1 + proofDepth(c, !orNode);
        best = orNode ? std::min(best, d) : std::max(best, d);
    }
    return best;
}

void PnsEngine::proofLine(int index, bool orNode, std::vector<Move>& line) const {
    const Node& n = nodes_[index];
    int chosen = -1, chosenDepth = 0;
    for (int i = 0; i < n.numChildren; ++i) {
        const int c = n.firstChild + i;
        if (nodes_[c].pn != 0) continue;
        const int d = proofDepth(c, !orNode);
        if (chosen < 0 || (orNode ? d < chosenDepth : d > chosenDepth)) {
            chosen = c;
            chosenDepth = d;
        }
    }
    if (chosen < 0) return;
    line.push_back(Move::fromRaw(nodes_[chosen].move));
    proofLine(chosen, !orNode, line);
}

bool PnsEngine::prove(Position& pos, uint64_t maxNodes, int maxMs, std::vector<Move>& line, uint64_t& nodes) {
    const auto start = std::chrono::steady_clock::now();
    const auto elapsed = [&] {
        return int(std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - start).count());
    };
    nodes_.clear();
    nodes_.reserve(std::min<std::size_t>(kMaxNodes, maxNodes ? maxNodes : kMaxNodes));
    nodes_.push_back(Node{});
    setLeaf(pos, nodes_[0], true, 0);
    // La raíz nunca es tablas por repetición: la partida sigue y hay que jugar
    if (nodes_[0].dn == 0 && nodes_[0].pn == kInf) {
        MoveList moves;
        generateLegal(pos, moves);
        if (moves.empty()) return false;
        nodes_[0].pn = 1;
        nodes_[0].dn = uint32_t(moves.size());
    }

    std::vector<int> path;
    std::vector<Move> made;
    stopRequested_ = false;
    uint64_t iterations = 0;
    while (nodes_[0].pn != 0 && nodes_[0].dn != 0) {
        if (nodes_.size() + 256 > kMaxNodes || (maxNodes && nodes_.size() >= maxNodes)) break;
        if ((++iterations & 63) == 0 && ((maxMs > 0 && elapsed() >= maxMs) || stopRequested_)) break;

        // Bajar hasta la hoja más prometedora
        path.assign(1, 0);
        int index = 0, ply = 0;
        while (nodes_[index].numChildren > 0) {
            const Node& n = nodes_[index];
            const bool orNode = ply % 2 == 0;
            int best = n.firstChild;
            for (int i = 1; i < n.numChildren; ++i) {
                const Node& c = nodes_[n.firstChild + i];
                const Node& b = nodes_[best];
                if (orNode ? c.pn < b.pn : c.dn < b.dn) best = n.firstChild + i;
            }
            const Move m = Move::fromRaw(nodes_[best].move);
            pos.makeMove(m);
            made.push_back(m);
            index = best;
            path.push_back(index);
            ++ply;
        }
        expand(pos, index, ply);
        // Subir actualizando los números de prueba
        for (int i = int(path.size()) - 1; i >= 0; --i) update(path[i], i % 2 == 0);
        while (!made.empty()) {
            pos.unmakeMove(made.back());
            made.pop_back();
        }
    }
    nodes = nodes_.size();
    if (nodes_[0].pn != 0) return false;
    line.clear();
    proofLine(0, true, line);
    return !line.empty();
}

Move PnsEngine::search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) {
    const auto start = std::chrono::steady_clock::now();
    const int movetime = limits.movetimeMs > 0 ? limits.movetimeMs : (limits.nodes || limits.depth ? 0 : kDefaultMovetimeMs);

    // Mitad del tiempo (o de los nodos) para intentar demostrar un mate
    std::vector<Move> line;
    uint64_t pnsNodes = 0;
    const bool proven = prove(pos, limits.nodes ? limits.nodes / 2 : 0, movetime / 2, line, pnsNodes);
    const int usedMs = int(std::chrono::duration_cast<std::chrono::milliseconds>(
                               std::chrono::steady_clock::now() - start).count());
    if (proven) {
        if (onInfo) {
            SearchInfo info;
            info.depth = int(line.size());
            info.seldepth = int(line.size());
            info.score = kMateScore - int(line.size());
            info.nodes = pnsNodes;
            info.timeMs = usedMs;
            info.pv = line;
            onInfo(info);
        }
        return line.front();
    }

    SearchLimits rest = limits;
    if (movetime) rest.movetimeMs = std::max(50, movetime - usedMs);
    if (limits.nodes) rest.nodes = std::max<uint64_t>(1000, limits.nodes - std::min(limits.nodes, pnsNodes));
    return fallback_.search(pos, rest, [&](const SearchInfo& i) {
        if (!onInfo) return;
        SearchInfo info = i;
        info.nodes += pnsNodes;
        info.timeMs += usedMs;
        onInfo(info);
    });
}

}  // namespace chess
