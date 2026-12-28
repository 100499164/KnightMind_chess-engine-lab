#pragma once

#include <atomic>
#include <chrono>
#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <vector>

#include "core/position.h"

namespace chess {

constexpr int kInfinity = 32001;
constexpr int kMateScore = 32000;
constexpr int kMateBound = kMateScore - 512;  // por encima: puntuación de mate
constexpr int kMaxPly = 128;

inline bool isMateScore(int score) { return score > kMateBound || score < -kMateBound; }

// Mate en N jugadas (positivo si gana el bando al turno)
inline int mateInMoves(int score) {
    return score > 0 ? (kMateScore - score + 1) / 2 : -(kMateScore + score) / 2;
}

struct SearchLimits {
    int depth = 0;           // 0 = sin límite
    int movetimeMs = 0;      // 0 = sin límite
    uint64_t nodes = 0;      // 0 = sin límite
    // Jugadas de la raíz que no se consideran (para buscar la segunda mejor). Solo lo respetan los
    // motores alfa-beta; el resto lo ignora.
    std::vector<Move> excluded;
};

struct SearchInfo {
    int depth = 0;
    int seldepth = 0;
    int score = 0;           // centipeones desde el punto de vista del bando al turno
    uint64_t nodes = 0;
    int timeMs = 0;
    std::vector<Move> pv;
};

using InfoCallback = std::function<void(const SearchInfo&)>;

// Control de tiempo y nodos compartido por los motores
class SearchClock {
public:
    void start(const SearchLimits& limits) {
        limits_ = limits;
        begin_ = std::chrono::steady_clock::now();
    }
    int elapsedMs() const {
        return int(std::chrono::duration_cast<std::chrono::milliseconds>(
                       std::chrono::steady_clock::now() - begin_).count());
    }
    bool outOfTime() const { return limits_.movetimeMs > 0 && elapsedMs() >= limits_.movetimeMs; }
    bool outOfNodes(uint64_t nodes) const { return limits_.nodes > 0 && nodes >= limits_.nodes; }
    const SearchLimits& limits() const { return limits_; }

private:
    SearchLimits limits_;
    std::chrono::steady_clock::time_point begin_;
};

class Engine {
public:
    virtual ~Engine() = default;

    virtual std::string id() const = 0;
    virtual std::string name() const = 0;
    virtual std::string description() const = 0;

    // Devuelve la mejor jugada. `pos` queda igual que estaba al terminar.
    virtual Move search(Position& pos, const SearchLimits& limits, const InfoCallback& onInfo) = 0;

    virtual void newGame() {}
    void stop() { stopRequested_ = true; }

protected:
    std::atomic<bool> stopRequested_{false};
};

struct EngineDescriptor {
    std::string id;
    std::string name;
    std::string description;
};

std::vector<EngineDescriptor> availableEngines();
std::unique_ptr<Engine> createEngine(const std::string& id);

}  // namespace chess
