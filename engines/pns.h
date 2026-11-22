#pragma once

#include <vector>

#include "engines/alphabeta.h"
#include "engines/engine.h"

namespace chess {

// "Cazamates": búsqueda por números de prueba (Proof-Number Search, Allis 1994). Construye un árbol
// Y-O en el que cada nodo guarda cuántas hojas faltan como mínimo para demostrar el mate (pn) y
// para refutarlo (dn), y expande siempre la hoja "más prometedora". No evalúa posiciones: solo
// demuestra. Si en la mitad de su tiempo no encuentra un mate forzado, juega con alfa-beta.
class PnsEngine final : public Engine {
public:
    std::string id() const override { return "pns"; }
    std::string name() const override { return "Cazamates"; }
    std::string description() const override {
        return "Búsqueda por números de prueba: demuestra mates forzados con certeza. Si no hay "
               "mate a la vista, recurre a alfa-beta.";
    }

    Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) override;
    void newGame() override { fallback_.newGame(); }

    // Intenta demostrar un mate del bando al turno. Devuelve true y la línea si lo consigue.
    bool prove(Position& pos, uint64_t maxNodes, int maxMs, std::vector<Move>& line, uint64_t& nodes);

private:
    struct Node {
        uint32_t pn = 1, dn = 1;
        int32_t firstChild = -1;
        uint16_t numChildren = 0;
        uint16_t move = 0;
    };

    static constexpr uint32_t kInf = 1u << 30;
    static constexpr int kMaxPly = 40;
    static constexpr std::size_t kMaxNodes = 1'500'000;

    void expand(Position& pos, int index, int ply);
    void setLeaf(Position& pos, Node& n, bool orNode, int ply);
    void update(int index, bool orNode);
    int proofDepth(int index, bool orNode) const;
    void proofLine(int index, bool orNode, std::vector<Move>& line) const;

    std::vector<Node> nodes_;
    AlphaBetaEngine fallback_;
};

}  // namespace chess
