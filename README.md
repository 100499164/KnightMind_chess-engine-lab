# ♞ Laboratorio de motores de ajedrez

Juega al ajedrez en el navegador contra **siete motores escritos desde cero en C++**, cada uno con una
técnica distinta: desde una jugada al azar hasta una búsqueda alfa-beta con red neuronal NNUE y un
MCTS al estilo AlphaZero. Los motores se compilan a **WebAssembly** y se ejecutan en un Web Worker, así
que todo funciona en el navegador, sin servidor.

**[▶ Jugar online](https://100499164.github.io/ChessEngine/)**

![Captura de la aplicación](docs/screenshot.png)

## Características

- **Siete motores propios**, de más débil a más fuerte, con una interfaz común (`engines/engine.h`).
- **Redes neuronales entrenadas por mí** con PyTorch e **inferidas con código C++ propio** (sin ONNX ni
  TensorFlow en tiempo de ejecución): una NNUE cuantizada en int16 con acumulador incremental y una red
  residual convolucional de política y valor.
- **Humano contra motor** o **motor contra motor**, con pausa y tiempo por jugada configurable.
- **Panel de análisis en directo**: evaluación, profundidad, nodos, nodos/s, línea principal en notación
  algebraica, flechas de la mejor jugada, barra de evaluación y gráfica de la partida.
- **Tablero hecho a mano**: arrastrar y soltar o clic-clic, animaciones, promoción, cuatro temas, sonidos
  sintetizados con WebAudio, historial navegable, deshacer, exportar PGN/FEN y diseño adaptable a móvil.
- **Núcleo de reglas verificado con perft**, con bitboards y magic bitboards.

## Los motores

| Motor | Técnica | Cómo piensa |
|---|---|---|
| **Aleatorio** | Azar | Elige cualquier jugada legal. |
| **Greedy** | Heurística a 1 jugada | Da mate si puede y si no captura la pieza más valiosa, sin mirar la respuesta. |
| **Minimax** | Búsqueda exhaustiva | Minimax puro sin podas a profundidad fija: el árbol crece como b^d y sufre el efecto horizonte. |
| **MCTS** | Monte Carlo Tree Search | UCT con cientos de miles de simulaciones cortas semialeatorias; árbol asimétrico. |
| **AlphaZero-lite** | Red neuronal + MCTS | MCTS PUCT guiado por una ResNet de política y valor (6 bloques × 64 filtros) en lugar de simulaciones aleatorias. Evalúa cientos de posiciones por segundo en vez de millones. |
| **Alpha-Beta** | Búsqueda moderna | Negamax PVS, profundización iterativa, ventanas de aspiración, quiescencia, tabla de transposición, null move, LMR, poda de futilidad, killers e historial. |
| **NNUE** | Red neuronal + Alpha-Beta | La búsqueda alfa-beta con una red NNUE 768→2×256→1 (SCReLU) en lugar de la evaluación clásica. |

### Resultados entre motores

Partidas con aperturas aleatorias, jugando cada apertura con ambos colores (`chess_cli match`, entre 50 y
500 ms por jugada):

| Enfrentamiento | Partidas | Resultado | Puntuación |
|---|---|---|---|
| Greedy vs Aleatorio | 20 | +20 =0 −0 | 100 % |
| Minimax vs Greedy | 20 | +20 =0 −0 | 100 % |
| MCTS vs Minimax | 20 | +20 =0 −0 | 100 % |
| AlphaZero-lite vs Minimax | 20 | +19 =0 −1 | 95 % |
| AlphaZero-lite vs MCTS | 20 | +14 =1 −5 | 72,5 % |
| Alpha-Beta vs MCTS | 10 | +10 =0 −0 | 100 % |
| Alpha-Beta vs AlphaZero-lite | 20 | +20 =0 −0 | 100 % |
| NNUE vs Alpha-Beta | 120 | +75 =15 −30 | 68,8 % (≈ +137 Elo) |
| NNUE vs AlphaZero-lite | 20 | +20 =0 −0 | 100 % |

Dos conclusiones interesantes:

- **La NNUE supera a la evaluación clásica escrita a mano**, aunque cada nodo le cuesta más: en la segunda
  ronda de entrenamiento aprendió de sus propias partidas y superó a su "maestro".
- **AlphaZero-lite gana al MCTS clásico**, porque la red sustituye a las simulaciones aleatorias, pero cae
  contra la búsqueda alfa-beta: en una CPU evalúa unas 500 posiciones por segundo, frente a los millones
  que recorre el alfa-beta. El AlphaZero original compensaba esa diferencia con TPUs y una red mucho mayor entrenada
  con millones de partidas de autojuego.

![Selección de rival](docs/setup.png)

## Arquitectura

```
                 ┌──────────────── navegador ────────────────┐
                 │                                           │
  TypeScript     │  UI (tablero, paneles)  ◄──postMessage──► Web Worker
  (Vite)         │        │                                  │
                 │   reglas (WASM)                      motores (WASM)
                 └────────┼──────────────────────────────────┼┘
                          │          embind (JSON)           │
  C++20          ┌────────▼──────────────────────────────────▼┐
                 │ core/     bitboards, magics, movegen legal, FEN, Zobrist, SAN
                 │ engines/  random · greedy · minimax · mcts · alphabeta · nnue · alphazero
                 │ nn/       inferencia NNUE (int16) y ResNet (float, NHWC, SIMD)
                 └────────────────────────────────────────────┘
                          ▲ pesos embebidos en el binario
  Python         ┌────────┴───────────────────────────────────┐
  (PyTorch)      │ training/  nnue_train.py · az_train.py     │◄── chess_cli datagen (autojuego)
                 └────────────────────────────────────────────┘
```

- Las **reglas** se ejecutan en el hilo principal (jugadas legales, SAN, fin de partida) y los **motores**
  en un Web Worker, porque la búsqueda bloquea. Cancelar una búsqueda es terminar el worker y crear otro.
- Las **redes** se convierten en arrays de bytes al compilar (`cmake/embed.cmake`), así que el `.wasm`
  ya las lleva dentro. Con SIMD de 128 bits la inferencia en el navegador va casi a la velocidad nativa.

## Entrenamiento de las redes

Todo el pipeline es propio, sin datos externos:

1. **Generación de datos** (`chess_cli datagen`): el motor juega contra sí mismo en paralelo (24 hilos)
   desde aperturas aleatorias y guarda posiciones con la puntuación de la búsqueda y el resultado final.
2. **NNUE** (`training/nnue_train.py`): 768 entradas (pieza × casilla por perspectiva), capa de 256
   neuronas por bando y salida SCReLU. Objetivo: mezcla de la evaluación y el resultado (WDL). Se exporta
   cuantizada (int16) y la paridad entre PyTorch y C++ se comprueba con `--check-fen`.
   - Ronda 1: 7,7 M posiciones del Alpha-Beta clásico → igualada con su maestro.
   - Ronda 2: +7,8 M posiciones jugadas por la propia NNUE → ≈ +137 Elo sobre el Alpha-Beta clásico.
3. **AlphaZero-lite** (`training/az_train.py`): ResNet de 529 k parámetros entrenada de forma supervisada
   con 8 M posiciones (política = jugada elegida por la búsqueda, valor = resultado + evaluación). La
   política acierta la jugada del motor en el 41,7 % de las posiciones de validación.

```bash
chess_cli datagen --out training/data/positions.bin --games 80000 --threads 23 --nodes 8000
python training/nnue_train.py --data training/data/positions.bin --out nets/default.nnue
chess_cli datagen --format policy --out training/data/policy.bin --games 60000 --threads 22
python training/az_train.py --data training/data/policy.bin --out nets/default.az
```

## Compilar y ejecutar

Requisitos: CMake ≥ 3.20, un compilador C++20 (clang, GCC o MSVC), [Emscripten](https://emscripten.org)
para la web, Node.js y, para entrenar, Python con PyTorch.

```bash
# Herramientas nativas y tests
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
ctest --test-dir build --output-on-failure

# Módulo WebAssembly (se genera en web/src/wasm)
emcmake cmake -S . -B build-wasm -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build-wasm

# Web
cd web && npm install && npm run dev
```

### Herramienta de línea de comandos

```bash
chess_cli perft 6                                   # 119 060 324 nodos
chess_cli search nnue --movetime 2000 --fen "..."   # análisis con cualquier motor
chess_cli match nnue alphabeta --games 40 --movetime 100
chess_cli eval "r3k2r/p1ppqpb1/..."                 # evaluación clásica y NNUE
```

## Tests

- **Perft** sobre las seis posiciones de referencia de chessprogramming.org (enroques, al paso,
  promociones, clavadas), coherencia del hash Zobrist incremental, FEN, SAN y fin de partida.
- **Motores**: todos devuelven jugadas legales sin alterar la posición y encuentran mates conocidos.
- **NNUE**: el acumulador incremental coincide exactamente con el recálculo completo en miles de
  posiciones aleatorias.
- **CI** con GitHub Actions: tests nativos en cada push y despliegue automático en GitHub Pages.

## Estructura

```
core/       reglas: bitboards, ataques (magic bitboards), posición, generador legal, fin de partida
engines/    los siete motores, evaluación clásica y tabla de transposición
nn/         inferencia NNUE y ResNet
bindings/   interfaz embind para WebAssembly
cli/        chess_cli: perft, search, match, eval, datagen
tests/      tests del núcleo y de los motores
training/   scripts de entrenamiento en PyTorch
nets/       redes entrenadas (embebidas en el binario al compilar)
web/        interfaz en TypeScript + Vite
```

## Créditos

Piezas «cburnett» de Colin M. L. Burnett (GPLv2+ / CC BY-SA 3.0), vía lichess.
