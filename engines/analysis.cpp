#include "engines/analysis.h"

#include <algorithm>
#include <sstream>

#include "core/attacks.h"
#include "core/movegen.h"

namespace chess::analysis {

namespace {

// En el intercambio estático el rey vale tanto que nunca captura hacia una casilla defendida
constexpr int kSeeValue[7] = {100, 300, 320, 500, 900, 20000, 0};
constexpr const char* kPieceName[7] = {"p", "n", "b", "r", "q", "k", ""};

std::string jsonString(const std::string& s) {
    std::string out = "\"";
    for (char c : s) {
        if (c == '"' || c == '\\') out += '\\';
        out += c;
    }
    return out + "\"";
}

Bitboard bit(int sq) { return Bitboard(1) << sq; }

PieceType capturedType(const Position& pos, Move m) {
    if (m.isEnPassant()) return PAWN;
    const Piece p = pos.pieceOn(m.to());
    return p == NO_PIECE || m.isCastle() ? NO_PIECE_TYPE : typeOf(p);
}

int material(const Position& pos, Color c) {
    int sum = 0;
    for (int pt = PAWN; pt <= QUEEN; ++pt) sum += kValue[pt] * popcount(pos.pieces(c, PieceType(pt)));
    return sum;
}

int balance(const Position& pos, Color us) { return material(pos, us) - material(pos, ~us); }

// Casillas que ataca una pieza de tipo `pt` y color `c` desde `sq` con la ocupación dada
Bitboard attacksFrom(PieceType pt, Color c, int sq, Bitboard occupied) {
    switch (pt) {
        case PAWN: return attacks::pawnAttacks[c][sq];
        case KNIGHT: return attacks::knightAttacks[sq];
        case BISHOP: return attacks::bishop(sq, occupied);
        case ROOK: return attacks::rook(sq, occupied);
        case QUEEN: return attacks::queen(sq, occupied);
        case KING: return attacks::kingAttacks[sq];
        default: return 0;
    }
}

// Material que gana `us` siguiendo una línea: se mide cuando le vuelve a tocar (tras la respuesta del
// rival), en la última posición completa de las primeras `maxPlies` medias jugadas
int lineGain(Position& pos, const std::vector<Move>& line, int maxPlies = 6) {
    const Color us = pos.sideToMove();
    const int start = balance(pos, us);
    std::vector<Move> played;
    int measured = 0;
    for (Move m : line) {
        if (int(played.size()) >= maxPlies || pos.parseUci(m.toUci()) != m) break;
        pos.makeMove(m);
        played.push_back(m);
        if (played.size() % 2 == 0 || played.size() == line.size()) measured = balance(pos, us) - start;
    }
    for (auto it = played.rbegin(); it != played.rend(); ++it) pos.unmakeMove(*it);
    return measured;
}

std::string lineJson(Position& pos, const Line& l) {
    std::string uci = "[", san = "[";
    std::vector<Move> played;
    for (Move m : l.pv) {
        if (pos.parseUci(m.toUci()) != m) break;
        if (!played.empty()) {
            uci += ',';
            san += ',';
        }
        uci += jsonString(m.toUci());
        san += jsonString(pos.toSan(m));
        pos.makeMove(m);
        played.push_back(m);
    }
    for (auto it = played.rbegin(); it != played.rend(); ++it) pos.unmakeMove(*it);
    const bool mate = isMateScore(l.score);
    return "{\"uci\":" + jsonString(l.move.toUci()) + ",\"san\":" + jsonString(pos.toSan(l.move)) +
           ",\"score\":" + std::to_string(l.score) +
           ",\"mate\":" + (mate ? std::to_string(mateInMoves(l.score)) : "null") + ",\"pv\":" + uci + "]" +
           ",\"pvSan\":" + san + "]}";
}

bool searchLine(Engine& engine, Position& pos, int ms, const std::vector<Move>& excluded, Line& out) {
    SearchLimits limits;
    limits.movetimeMs = std::max(ms, 1);
    limits.excluded = excluded;
    bool gotInfo = false;
    const Move best = engine.search(pos, limits, [&](const SearchInfo& info) {
        out.score = info.score;
        out.pv = info.pv;
        gotInfo = true;
    });
    if (!best) return false;
    out.move = best;
    if (!gotInfo || out.pv.empty() || out.pv[0] != best) out.pv = {best};
    return true;
}

}  // namespace

int see(const Position& pos, Move m) {
    if (m.isCastle()) return 0;
    const int from = m.from(), to = m.to();
    const Color mover = colorOf(pos.pieceOn(from));
    int gain[40];
    int d = 0;
    const PieceType captured = capturedType(pos, m);
    gain[0] = captured == NO_PIECE_TYPE ? 0 : kSeeValue[captured];
    PieceType onSquare = typeOf(pos.pieceOn(from));
    if (m.isPromotion()) {
        gain[0] += kSeeValue[m.promotionType()] - kSeeValue[PAWN];
        onSquare = m.promotionType();
    }
    Bitboard occupied = pos.pieces();
    if (m.isEnPassant()) occupied ^= bit(mover == WHITE ? to - 8 : to + 8);
    Bitboard fromSet = bit(from);
    Color side = mover;
    do {
        ++d;
        gain[d] = kSeeValue[onSquare] - gain[d - 1];  // si el rival captura la pieza que acaba de llegar
        if (std::max(-gain[d - 1], gain[d]) < 0) break;
        occupied ^= fromSet;
        side = ~side;
        const Bitboard attackers = pos.attackersTo(to, occupied) & occupied & pos.pieces(side);
        fromSet = 0;
        for (int pt = PAWN; pt <= KING; ++pt) {
            const Bitboard set = attackers & pos.pieces(PieceType(pt));
            if (set) {
                fromSet = bit(lsb(set));
                onSquare = PieceType(pt);
                break;
            }
        }
    } while (fromSet && d < 38);
    while (--d) gain[d - 1] = -std::max(-gain[d - 1], gain[d]);
    return gain[0];
}

int threatOn(Position& pos, int sq) {
    MoveList moves;
    generateLegal(pos, moves);
    int best = 0;
    for (Move m : moves)
        if (m.to() == sq && m.isCapture() && !m.isEnPassant()) best = std::max(best, see(pos, m));
    return best;
}

bool bestTwo(Engine& engine, Position& pos, int firstMs, int secondMs, Line& best, Line& second, bool& hasSecond) {
    hasSecond = false;
    if (!searchLine(engine, pos, firstMs, {}, best)) return false;
    if (secondMs > 0) hasSecond = searchLine(engine, pos, secondMs, {best.move}, second);
    return true;
}

std::string analyzePosition(Engine& engine, Position& pos, int firstMs, int secondMs) {
    MoveList moves;
    generateLegal(pos, moves);
    Line best, second;
    bool hasSecond = false;
    if (moves.empty() || !bestTwo(engine, pos, firstMs, moves.size() > 1 ? secondMs : 0, best, second, hasSecond))
        return "{\"legal\":0,\"best\":null,\"second\":null}";
    return "{\"legal\":" + std::to_string(moves.size()) + ",\"best\":" + lineJson(pos, best) +
           ",\"second\":" + (hasSecond ? lineJson(pos, second) : "null") + "}";
}

std::vector<Move> parseLine(const Position& start, const std::string& ucis) {
    std::vector<Move> line;
    Position pos = start;
    std::istringstream in(ucis);
    std::string token;
    while (in >> token) {
        const Move m = pos.parseUci(token);
        if (!m) break;
        line.push_back(m);
        pos.makeMove(m);
    }
    return line;
}

std::string moveFacts(Position& pos, Move played, const std::vector<Move>& bestPv, const std::vector<Move>& replyPv) {
    const Color us = pos.sideToMove(), them = ~us;
    MoveList legal;
    generateLegal(pos, legal);
    const int from = played.from(), to = played.to();
    const PieceType moved = typeOf(pos.pieceOn(from));
    const PieceType captured = capturedType(pos, played);
    const int capturedValue = (captured == NO_PIECE_TYPE ? 0 : kValue[captured]) +
                              (played.isPromotion() ? kValue[played.promotionType()] - kValue[PAWN] : 0);

    // Amenazas que había sobre nuestras piezas antes de jugar (como si el rival moviera ya)
    int threatBefore[64] = {};
    if (!pos.inCheck()) {
        pos.makeNullMove();
        Bitboard own = pos.pieces(us) & ~pos.pieces(us, KING);
        while (own) {
            const int sq = popLsb(own);
            threatBefore[sq] = threatOn(pos, sq);
        }
        pos.unmakeNullMove();
    }

    pos.makeMove(played);
    MoveList replies;
    generateLegal(pos, replies);
    const bool check = pos.inCheck();
    const bool mate = check && replies.empty();

    // Piezas propias que el rival puede ganar ahora y antes no podía
    struct Hang { int sq; PieceType pt; int loss; };
    std::vector<Hang> hangs;
    int maxThreat = 0, maxThreatSq = -1;
    if (!replies.empty()) {
        Bitboard own = pos.pieces(us) & ~pos.pieces(us, KING);
        while (own) {
            const int sq = popLsb(own);
            const int threat = threatOn(pos, sq);
            if (threat > maxThreat) {
                maxThreat = threat;
                maxThreatSq = sq;
            }
            const int before = threatBefore[sq == to ? from : sq];
            if (threat - capturedValue >= 100 && threat > before + 50)
                hangs.push_back({sq, typeOf(pos.pieceOn(sq)), threat});
        }
    }
    std::sort(hangs.begin(), hangs.end(), [](const Hang& a, const Hang& b) { return a.loss > b.loss; });

    // Sacrificio: se entrega al menos el equivalente a dos peones en el intercambio inmediato
    const bool sacrifice = !replies.empty() && maxThreat - capturedValue >= 200;

    // Horquilla: la pieza movida ataca dos o más objetivos que valen más que ella o están sin defender
    // (el rey cuenta), y no se la puede capturar con ganancia
    std::vector<int> forkTargets;
    if (!mate && moved != KING) {
        const PieceType nowType = played.isPromotion() ? played.promotionType() : moved;
        Bitboard targets = attacksFrom(nowType, us, to, pos.pieces()) & pos.pieces(them);
        while (targets) {
            const int sq = popLsb(targets);
            const PieceType pt = typeOf(pos.pieceOn(sq));
            const bool defended = pos.attackersTo(sq, pos.pieces()) & pos.pieces(them);
            if (pt == KING || kValue[pt] > kValue[nowType] || (!defended && pt != PAWN)) forkTargets.push_back(sq);
        }
        if (forkTargets.size() < 2 || threatOn(pos, to) >= 100) forkTargets.clear();
    }

    // Defensa: la pieza más amenazada antes deja de estarlo (y no era la que se ha capturado)
    int defendedSq = -1;
    {
        int worst = 0, worstSq = -1;
        for (int sq = 0; sq < 64; ++sq)
            if (threatBefore[sq] > worst) {
                worst = threatBefore[sq];
                worstSq = sq;
            }
        if (worst >= 200 && !replies.empty()) {
            const int now = worstSq == from ? to : worstSq;
            const Piece p = pos.pieceOn(now);
            if (p != NO_PIECE && colorOf(p) == us && threatOn(pos, now) < 100) defendedSq = now;
        }
    }
    const PieceType defendedType = defendedSq >= 0 ? typeOf(pos.pieceOn(defendedSq)) : NO_PIECE_TYPE;
    std::vector<std::pair<int, PieceType>> forkInfo;
    for (int sq : forkTargets) forkInfo.push_back({sq, typeOf(pos.pieceOn(sq))});
    const PieceType threatType = maxThreatSq >= 0 ? typeOf(pos.pieceOn(maxThreatSq)) : NO_PIECE_TYPE;
    pos.unmakeMove(played);

    std::vector<Move> playedLine{played};
    playedLine.insert(playedLine.end(), replyPv.begin(), replyPv.end());
    const int bestGain = bestPv.empty() ? 0 : lineGain(pos, bestPv);
    const int playedGain = lineGain(pos, playedLine);

    const bool backRank = rankOf(from) == (us == WHITE ? 0 : 7);
    std::string json = "{\"san\":" + jsonString(pos.toSan(played)) + ",\"piece\":\"" + kPieceName[moved] +
                       "\",\"from\":\"" + squareToString(from) + "\",\"to\":\"" + squareToString(to) + "\"";
    json += ",\"capture\":" + (captured == NO_PIECE_TYPE ? std::string("null") : "\"" + std::string(kPieceName[captured]) + "\"");
    json += std::string(",\"check\":") + (check ? "true" : "false");
    json += std::string(",\"mate\":") + (mate ? "true" : "false");
    json += ",\"promotion\":" + (played.isPromotion() ? "\"" + std::string(kPieceName[played.promotionType()]) + "\"" : std::string("null"));
    json += std::string(",\"castle\":") + (played.isCastle() ? "true" : "false");
    json += std::string(",\"onlyLegal\":") + (legal.size() == 1 ? "true" : "false");
    json += std::string(",\"develops\":") + ((moved == KNIGHT || moved == BISHOP) && backRank ? "true" : "false");
    json += ",\"hangs\":[";
    for (std::size_t i = 0; i < hangs.size() && i < 2; ++i) {
        if (i) json += ',';
        json += "{\"piece\":\"" + std::string(kPieceName[hangs[i].pt]) + "\",\"square\":\"" + squareToString(hangs[i].sq) +
                "\",\"loss\":" + std::to_string(hangs[i].loss) + "}";
    }
    json += "]";
    json += ",\"sacrifice\":" + (sacrifice ? "{\"piece\":\"" + std::string(kPieceName[threatType]) + "\",\"value\":" +
                                              std::to_string(maxThreat - capturedValue) + "}"
                                           : std::string("null"));
    json += ",\"fork\":[";
    for (std::size_t i = 0; i < forkInfo.size(); ++i) {
        if (i) json += ',';
        json += "{\"piece\":\"" + std::string(kPieceName[forkInfo[i].second]) + "\",\"square\":\"" +
                squareToString(forkInfo[i].first) + "\"}";
    }
    json += "]";
    json += ",\"defends\":" + (defendedSq >= 0 ? "{\"piece\":\"" + std::string(kPieceName[defendedType]) +
                                                    "\",\"square\":\"" + squareToString(defendedSq) + "\"}"
                                                 : std::string("null"));
    json += ",\"bestGain\":" + std::to_string(bestGain) + ",\"playedGain\":" + std::to_string(playedGain) + "}";
    return json;
}

}  // namespace chess::analysis
