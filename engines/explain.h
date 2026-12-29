#pragma once

#include <string>

#include "core/position.h"

// Explicadores: versiones didácticas y pequeñas de las ideas de los motores, pensadas para dibujarse en
// la web. No juegan: registran lo que hacen (qué nodos visitan, qué podan, cómo crece el árbol, qué ve la
// red) y lo devuelven en JSON. Los motores de juego no se tocan.
namespace chess::explain {

// Minimax con poda alfa-beta sobre un árbol recortado: en cada nodo solo las `width` jugadas más
// prometedoras (según la evaluación estática tras jugarlas), hasta `depth` medias jugadas. Con
// `goodOrdering` se exploran primero las prometedoras; sin ella, al revés (el peor caso para la poda).
// Los valores van desde el punto de vista del bando que mueve en la raíz.
struct AlphaBetaCounts {
    int minimaxNodes = 0;    // nodos que visita minimax sin poda en el mismo árbol
    int alphaBetaNodes = 0;  // nodos que visita alfa-beta con el orden pedido
    int rootValue = 0;       // valor minimax de la raíz (igual con y sin poda)
    int minimaxValue = 0;
};
std::string alphaBeta(Position& pos, int depth, int width, bool goodOrdering, AlphaBetaCounts* counts = nullptr);

// MCTS (UCT) con simulaciones cortas como el motor MCTS. Devuelve fotos del árbol tras ciertas
// iteraciones: estadísticas de los hijos de la raíz y de los nietos más visitados, y el recorrido de la
// última iteración (selección, expansión, simulación y resultado) para animar las cuatro fases.
std::string mcts(Position& pos, int iterations, unsigned seed = 1);

// Lo que ve la NNUE: evaluación, cuánto aporta cada pieza (la evaluación con ella menos sin ella) y las
// activaciones de las 256 neuronas de cada acumulador tras la SCReLU.
std::string nnue(const Position& pos);

// Política y valor de la ResNet de AlphaZero-lite: probabilidad de cada jugada legal y valor de la posición.
std::string policy(const Position& pos, int top = 10);

// Minimax puro sobre el mismo árbol recortado que `alphaBeta`, sin poda: se visitan todos los nodos y
// cada uno guarda su valor y el paso en que se conoce, para animar cómo suben los valores.
std::string minimaxTree(Position& pos, int depth, int width);

// Lo que hace el codicioso: material tras cada jugada (o mate), ordenadas de mejor a peor, y lo que no ve:
// la mejor respuesta del rival por material y el balance que queda tras ella.
std::string greedy(Position& pos);

// La evaluación evolutiva desglosada por términos (material, tablas, peones, torres, movilidad, pareja de
// alfiles, rey, turno), interpolada por fase y desde las blancas; y el material evolucionado frente al
// escrito a mano.
std::string evolvedTerms(const Position& pos);

// Búsqueda por números de prueba (la idea de Cazamates) con fotos del árbol: números de prueba (pn) y de
// refutación (dn) de los hijos y nietos de la raíz, el camino hasta el nodo más prometedor de cada
// iteración y, si se demuestra el mate, la línea. `maxDepth` en medias jugadas.
std::string pns(Position& pos, int maxNodes = 20000, int maxDepth = 9);

// MCTS con PUCT al estilo AlphaZero: la red de política da las prioridades, la de valor sustituye a la
// simulación. Fotos tras ciertas simulaciones con prioridad, visitas, Q y U de los hijos de la raíz.
std::string puct(Position& pos, int simulations = 200);

}  // namespace chess::explain
