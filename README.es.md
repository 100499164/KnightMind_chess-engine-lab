# ♞ KnightMind · laboratorio de motores de ajedrez

[![CI](https://github.com/100499164/ChessEngine/actions/workflows/ci.yml/badge.svg)](https://github.com/100499164/ChessEngine/actions/workflows/ci.yml)
[![Deploy](https://github.com/100499164/ChessEngine/actions/workflows/deploy.yml/badge.svg)](https://github.com/100499164/ChessEngine/actions/workflows/deploy.yml)
[![Licencia: AGPL v3](https://img.shields.io/badge/license-AGPL%20v3-22d3ee.svg)](LICENSE)

[English](README.md) · **Español**

Juega al ajedrez en el navegador contra **diez motores escritos desde cero en C++**, cada uno con una
técnica distinta: desde una jugada al azar hasta una búsqueda alfa-beta con red neuronal NNUE, un MCTS
al estilo AlphaZero, una búsqueda que *demuestra* mates y una evaluación descubierta por un algoritmo
genético. Los motores se compilan a **WebAssembly** y se ejecutan en un Web Worker, así que todo
funciona en el navegador, sin servidor.

**[▶ Jugar online](https://100499164.github.io/ChessEngine/)** · se puede instalar como app y funciona sin conexión

![La intro: unos láseres trazan el tablero, se alza la escalera Elo de los motores, se juegan unas jugadas y aparece KnightMind](docs/es/intro.webp)

![Página de inicio con una partida en directo entre dos motores](docs/es/screenshot.png)

## Características

- **Diez motores propios** con una interfaz común (`engines/engine.h`), ordenados por el Elo que sacan
  en un **torneo todos contra todos** (`chess_cli tournament`).
- **Redes neuronales entrenadas por mí** con PyTorch e **inferidas con código C++ propio** (sin ONNX ni
  TensorFlow en tiempo de ejecución): una NNUE cuantizada en int16 con acumulador incremental y una red
  residual convolucional de política y valor.
- **Una evaluación evolucionada**: 45 pesos que un algoritmo genético en C++ (`chess_cli evolve`) ajusta
  desde valores aleatorios hasta jugar a la par de la evaluación escrita a mano.
- **Opciones de partida**: cada ayuda visual se activa por separado (barra de evaluación, flechas,
  análisis, gráfica, jugadas legales, última jugada, coordenadas), deshacer permitido o no, pistas
  limitadas, **reloj** con incremento Fischer y derrota por tiempo, posición inicial desde FEN,
  **posiciones de entrenamiento** con objetivo y **Chess960**. El diálogo de nueva partida muestra al
  rival elegido con su diagrama característico, un tablero de muestra que reacciona a las ayudas que
  activas y la posición de la que saldrás, y recuerda tu última elección.
- **Partidas que no se pierden**: la partida en curso se guarda en el navegador y vuelve tras recargar,
  y se pausa mientras estás en otra página. Puedes abandonar (con un segundo clic para confirmar) o
  detener una partida entre motores, y el PGN exportado recoge cómo terminó.
- **Modo a ciegas**: sin tablero ni historial. El motor anuncia su jugada en texto y por voz (Web Speech)
  y tú escribes la tuya en notación algebraica española o inglesa, con autocompletado, avisos de jugada
  ilegal o ambigua y consulta de casillas como pista.
- **KnightMind, la mascota**: un caballo robot dibujado en SVG con ocho expresiones. Presenta la web con una
  intro animada, se apoya en el tablero de la portada (sus ojos siguen al ratón y habla si le haces clic), comenta en directo la partida entre motores
  y te acompaña en la tuya: piensa cuando piensa el motor, avisa de los errores grandes, se le enciende la
  bombilla con las pistas y celebra o se lamenta al final.
- **Análisis de partidas**: pega un PGN o analiza la partida que acabas de jugar. NNUE busca la mejor y
  la segunda mejor jugada de cada posición (una búsqueda que excluye jugadas de la raíz dice si una
  jugada era la única buena) y el C++ saca los hechos de cada jugada: capturas, piezas que quedan
  colgando (intercambio estático), horquillas, sacrificios, mates. Con eso, cada jugada recibe su clase
  (brillante, genial, mejor, excelente, buena, teoría, forzada, imprecisión, error, fallo, error grave),
  con su icono en el tablero y una frase que explica por qué. Las aperturas se nombran con la lista de
  lichess, la línea del motor se puede reproducir en el tablero, hay botones para saltar entre los
  momentos clave, el resumen da la precisión por fases y un rendimiento estimado, y cada error se puede
  **reintentar** en el tablero.
- **Problemas tácticos**: 300 problemas sacados de partidas entre los motores (`chess_cli puzzles`),
  con la solución comprobada jugada a jugada por NNUE para que cada jugada sea la única buena. Filtros
  por tema y dificultad, una puntuación que se mueve como el Elo y una racha guardadas en el navegador.
- **«Míralo pensar», un recorrido guiado en las diez fichas de motor**: pasos numerados que narra la
  mascota con cifras de la posición del tablero, una línea de tiempo para reproducirlos o recorrerlos y un
  tablero que se cambia jugando. Los datos salen de trazadores C++ aparte (`engines/explain.cpp`): el
  dado de Aleatorio y lo que cuesta, el recuento de material de Greedy y la respuesta que no ve, las capas
  de entrada y la política de Intuición, el árbol completo de minimax con los valores subiendo, las podas
  de alfa-beta y el orden de las jugadas, las cuatro fases de MCTS y cómo convergen sus visitas, el PUCT
  de AlphaZero (Q + U) frente a las prioridades, los números de prueba de Cazamates, la evaluación
  evolutiva término a término y lo que aporta cada pieza según la NNUE.
- **En español y en inglés**: diccionarios tipados con la misma forma comprobada por TypeScript,
  incluidas las fichas de los motores y la voz y la notación del modo a ciegas.
- **Humano contra motor** o **motor contra motor**, con panel de análisis en directo: evaluación,
  profundidad, nodos/s, línea principal, flechas de la mejor jugada y gráfica de la partida.
- **Interfaz editorial**: página de inicio con una partida en directo entre dos motores, una ficha por
  motor con su algoritmo y sus cifras, y la clasificación del torneo con un diagrama por motor.
- **Tablero hecho a mano**: arrastrar y soltar o clic-clic, animaciones, promoción, cinco temas, sonidos
  sintetizados con WebAudio, historial navegable, exportar PGN/FEN y diseño adaptable a móvil.
- **Núcleo de reglas verificado con perft**, con bitboards y magic bitboards, también en Chess960.
- **App instalable que funciona sin conexión** (PWA): un service worker escrito a mano guarda la web
  entera, motores y redes incluidos, en la primera visita.

![Partida motor contra motor con el análisis en directo](docs/es/play.png)

![Análisis de la partida de la Ópera: el sacrificio de dama de Morphy, clasificado como brillante, con su icono en el tablero, la explicación y el resumen](docs/es/review.png)

![La página de problemas](docs/es/puzzles.png)

![El recorrido de Greedy: se come el peón de d5 con la dama creyendo que gana un peón y no ve la respuesta que le deja ocho peones y medio por debajo](docs/es/explainer.png)

## Los motores

| Motor | Técnica | Cómo piensa |
|---|---|---|
| **Aleatorio** | Azar | Elige cualquier jugada legal. |
| **Greedy** | Heurística a 1 jugada | Da mate si puede y si no captura la pieza más valiosa, sin mirar la respuesta. |
| **Intuición** | Red neuronal sin búsqueda | Juega la jugada favorita de la política de la ResNet de AlphaZero-lite, con una sola evaluación. Separa lo que sabe la red de lo que aporta la búsqueda. |
| **Minimax** | Búsqueda exhaustiva | Minimax puro sin podas a profundidad fija: el árbol crece como b^d y sufre el efecto horizonte. |
| **MCTS** | Monte Carlo Tree Search | UCT con cientos de miles de simulaciones cortas semialeatorias; árbol asimétrico. |
| **AlphaZero-lite** | Red neuronal + MCTS | MCTS PUCT guiado por una ResNet de política y valor (6 bloques × 64 filtros) en lugar de simulaciones aleatorias. Evalúa cientos de posiciones por segundo en vez de millones. |
| **Cazamates** | Proof-Number Search | Búsqueda best-first sobre un árbol Y-O que *demuestra* mates forzados (Allis, 1994); si no encuentra ninguno, juega con Alpha-Beta. |
| **Evolutivo** | Algoritmo genético + Alpha-Beta | La búsqueda de Alpha-Beta con una evaluación de 45 pesos que no ha ajustado nadie: los ha encontrado la evolución partiendo de pesos aleatorios. |
| **Alpha-Beta** | Búsqueda moderna | Negamax PVS, profundización iterativa, ventanas de aspiración, quiescencia, tabla de transposición, null move, LMR, poda de futilidad, killers e historial. |
| **NNUE** | Red neuronal + Alpha-Beta | La búsqueda alfa-beta con una red NNUE 768→2×256→1 (SCReLU) en lugar de la evaluación clásica. |

### La escalera Elo

Torneo todos contra todos con `chess_cli tournament`: 30 partidas por emparejamiento
(1350 en total) a 1000 ms por jugada, desde aperturas aleatorias de 6 medias jugadas que se juegan con
ambos colores. El Elo se estima por máxima verosimilitud (Bradley-Terry) y es relativo: el motor aleatorio
vale 0, así que no es comparable con el Elo FIDE.

| # | Motor | Elo | Puntos | % |
|---|---|---|---|---|
| 1 | **NNUE** | 1730 | 262,5 / 270 | 97,2 % |
| 2 | **Evolutivo** | 1422 | 218 / 270 | 80,7 % |
| 3 | **Alpha-Beta** | 1388 | 212 / 270 | 78,5 % |
| 4 | **Cazamates** | 1343 | 204 / 270 | 75,6 % |
| 5 | **AlphaZero-lite** | 934 | 133 / 270 | 49,3 % |
| 6 | **MCTS** | 894 | 126 / 270 | 46,7 % |
| 7 | **Minimax** | 726 | 96,5 / 270 | 35,7 % |
| 8 | **Intuición** | 511 | 62 / 270 | 23 % |
| 9 | **Greedy** | 302 | 33,5 / 270 | 12,4 % |
| 10 | **Aleatorio** | 0 | 2,5 / 270 | 0,9 % |

Lo que dicen los enfrentamientos directos:

- **La NNUE domina**: +27 =0 −3 contra el Alpha-Beta clásico con exactamente la misma búsqueda. Solo
  cambia la evaluación, aprendida en tres rondas de autojuego.
- **La evolución supera a la evaluación escrita a mano**: Evolutivo gana al Alpha-Beta clásico por
  +14 =8 −8 partiendo de pesos aleatorios.
- **La búsqueda es lo que hace fuerte a la red**: Intuición, la misma red de AlphaZero-lite sin árbol, pierde
  +0 =0 −30 contra él.
- **AlphaZero-lite gana al MCTS clásico** (+15 =4 −11), porque la red sustituye a las simulaciones,
  pero cae contra la búsqueda alfa-beta (+0 =1 −29): en una CPU evalúa unas 500 posiciones por
  segundo frente a los millones del alfa-beta. El AlphaZero original compensaba esa diferencia con TPUs.
- **Cazamates** cede algo de fuerza frente a Alpha-Beta (+6 =12 −12) por dedicar la mitad del tiempo a
  buscar mates, pero los que encuentra los juega con certeza: el mate en 3 de las posiciones de
  entrenamiento lo demuestra con 192 nodos, donde Alpha-Beta necesita 23 285.

Un experimento que no llegó a publicarse: una **NNUE-XL** (cubos de rey, 2 × 512 neuronas y 8 cabezas de
salida) predecía mejor los datos de entrenamiento, pero a profundidad fija empataba con la NNUE pequeña y,
al ser más lenta por nodo (3 MB de pesos frente a 386 KB), perdía con un 31 % a igual tiempo, incluso
entrenada con las 25,5 M posiciones. Lo más probable es que su menor error de validación saliera de
memorizar posiciones de las mismas partidas, que caían a ambos lados de la división aleatoria.

![Selección de rival](docs/es/setup.png)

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
                 │ engines/  random · greedy · policy · minimax · mcts · alphazero · pns ·
                 │           evolved · alphabeta · nnue · explicadores
                 │ nn/       inferencia NNUE (int16) y ResNet (float, NHWC, SIMD)
                 └────────────────────────────────────────────┘
                          ▲ pesos embebidos en el binario
  Python         ┌────────┴───────────────────────────────────┐
  (PyTorch)      │ training/  nnue_train.py · az_train.py     │◄── chess_cli datagen (autojuego)
                 └────────────────────────────────────────────┘
                 ┌────────────────────────────────────────────┐
  C++            │ chess_cli evolve → nets/evolved.txt        │    algoritmo genético
                 └────────────────────────────────────────────┘
```

- Las **reglas** se ejecutan en el hilo principal (jugadas legales, SAN, fin de partida) y los **motores**
  en un Web Worker, porque la búsqueda bloquea. Cancelar una búsqueda es terminar el worker y crear otro.
- Los mismos bindings se compilan **dos veces**: un módulo ligero solo con las reglas (171 KB, 68 KB con
  gzip) para el hilo principal y el completo, con los motores y sus redes (1,7 MB), para el worker. Junto
  con los números mágicos precalculados, la página de juego pasó de 46 a 87 en el rendimiento de
  Lighthouse en móvil.
- Las **redes** se convierten en arrays de bytes al compilar (`cmake/embed.cmake`), así que el `.wasm`
  ya las lleva dentro. Con SIMD de 128 bits la inferencia en el navegador va casi a la velocidad nativa.
- El **idioma de la interfaz** se decide una vez al cargar la página (el que eligió el visitante o, si
  no, inglés) y cada módulo lee sus textos de un diccionario tipado; cambiarlo lo guarda y recarga.

## Entrenamiento

Todo el pipeline es propio, sin datos externos:

1. **Generación de datos** (`chess_cli datagen`): el motor juega contra sí mismo en paralelo (24 hilos)
   desde aperturas aleatorias y guarda posiciones con la puntuación de la búsqueda y el resultado final.
2. **NNUE** (`training/nnue_train.py`): 768 entradas (pieza × casilla por perspectiva), capa de 256
   neuronas por bando y salida SCReLU. Objetivo: mezcla de la evaluación y el resultado (WDL). Se exporta
   cuantizada (int16) y la paridad entre PyTorch y C++ se comprueba con `--check-fen`.
   - Ronda 1: 7,7 M posiciones del Alpha-Beta clásico → igualada con su maestro.
   - Ronda 2: +7,8 M posiciones jugadas por la propia NNUE → ≈ +137 Elo sobre el Alpha-Beta clásico.
   - Ronda 3: +10 M posiciones de la NNUE de la ronda 2 a 20 000 nodos por jugada → 71,5 % contra la
     ronda 2 en 100 partidas a 400 ms (≈ +160 Elo).
3. **AlphaZero-lite** (`training/az_train.py`): ResNet de 529 k parámetros entrenada de forma supervisada
   con 8 M posiciones (política = jugada elegida por la búsqueda, valor = resultado + evaluación). La
   política acierta la jugada del motor en el 41,7 % de las posiciones de validación.
4. **Evolutivo** (`chess_cli evolve`): 48 genomas aleatorios de 45 pesos (material de medio juego y final,
   escala de las tablas pieza-casilla, estructura de peones, torres, movilidad, seguridad del rey). En cada
   una de las 200 generaciones, cada genoma juega partidas cortas a 2 500 nodos por jugada contra seis
   rivales al azar de la población. Selección por torneo,
   cruce uniforme, mutación gaussiana que se enfría y elitismo. Cada 10 generaciones el mejor genoma se
   mide contra la evaluación clásica: empieza con un 28 % y termina en torno al 55 %, con valores de
   pieza coherentes (P 134 · C 517 · A 565 · T 675 · D 1393) que nadie le ha dicho.

```bash
chess_cli datagen --out training/data/positions.bin --games 80000 --threads 23 --nodes 8000
python training/nnue_train.py --data training/data/positions.bin --out nets/default.nnue
chess_cli datagen --format policy --out training/data/policy.bin --games 60000 --threads 22
python training/az_train.py --data training/data/policy.bin --out nets/default.az
chess_cli evolve --pop 48 --gens 200 --games 6 --nodes 2500 --out nets/evolved.txt --log web/src/data/evolution.json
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
chess_cli eval "r3k2r/p1ppqpb1/..."                 # evaluación clásica, NNUE y evolutiva
chess_cli chess960 518                              # FEN de la posición Chess960 nº 518
chess_cli tournament --games 30 --movetime 1000     # escalera Elo → web/src/data/results.json
chess_cli analyze --movetime 1000 --fen "..."       # mejor y segunda mejor jugada, en JSON
chess_cli facts e2e4 --fen "..."                    # hechos de una jugada: piezas colgando, horquillas…
chess_cli calibrate --games 16 --movetime 100       # precisión del análisis → recta de Elo, web/src/data/accuracy-elo.json
chess_cli puzzles --count 300                       # saca problemas → web/src/data/puzzles.json
```

El rendimiento estimado del análisis sale de `chess_cli calibrate`: cada motor juega contra sí mismo,
NNUE analiza las partidas con las mismas fórmulas que la web y se ajusta una recta entre la precisión en
posiciones disputadas (20–80 % de ganar) y el Elo del torneo (r = 0,93). Es un Elo relativo a este
laboratorio, no de FIDE.

## Tests

- **Perft** sobre las seis posiciones de referencia de chessprogramming.org (enroques, al paso,
  promociones, clavadas) y cinco posiciones de Chess960, coherencia del hash Zobrist incremental, FEN
  (X-FEN y Shredder-FEN), SAN y fin de partida.
- **Motores**: todos devuelven jugadas legales sin alterar la posición y encuentran mates conocidos;
  Cazamates demuestra mates en 1, 3 y 5 medias jugadas con su longitud exacta y no "demuestra" nada
  en la posición inicial.
- **NNUE**: el acumulador incremental coincide exactamente con el recálculo completo en miles de
  posiciones aleatorias.
- **Explicadores**: el árbol alfa-beta da el mismo valor que minimax y el minimax completo no poda nada,
  la ordenación cambia los nodos visitados, se detecta el punto ciego de Greedy, los términos evolutivos
  suman exactamente su evaluación, el trazador de números de prueba demuestra un mate en 2 con sus tres
  medias jugadas (y nada en la posición inicial), las visitas de PUCT cuadran con sus simulaciones y las
  fotos de MCTS y las aportaciones de la NNUE son coherentes.
- **Hechos del análisis**: valores de intercambio estático, una dama colgando, una horquilla de caballo,
  un sacrificio griego (y un cambio normal que no lo es) y una búsqueda con jugadas excluidas en la raíz
  que nunca las devuelve.
- **Web, tests unitarios (Vitest)**: notación española e inglesa del modo a ciegas, reloj con
  temporizadores simulados, persistencia de las opciones, resultados del torneo, lectura de PGN,
  clasificación de jugadas (un caso por clase), explicaciones, búsqueda de aperturas, rendimiento
  estimado, puntuación y elección de problemas, y diccionarios con la misma forma en los dos idiomas.
- **Web, extremo a extremo (Playwright)**: intro, navegación, opciones de partida, pistas, deshacer,
  derrota por tiempo con reloj simulado, modo a ciegas con voz simulada, enroque de Chess960 arrastrando,
  análisis de partidas (la teoría y el sacrificio brillante de dama de la partida de la Ópera, la línea
  del motor, reintentar un mate que se escapó), problemas resueltos con clics, explicadores, desbordamiento en móvil de cada página, partida **sin conexión**,
  ni una palabra en español con el navegador en inglés y una auditoría de accesibilidad con **axe** (WCAG 2.1 AA)
  de cada página en los dos idiomas. Cualquier error de consola hace
  fallar la prueba.
- **CI** con GitHub Actions: tests nativos; compilación WebAssembly, tests unitarios y de extremo a
  extremo de la web; auditoría **Lighthouse** de cada página que hace fallar la compilación por debajo de 100 en
  accesibilidad, 95 en buenas prácticas y SEO o 90 en rendimiento, y despliegue automático en GitHub Pages.

```bash
cd web
npm test            # tests unitarios
npm run build       # requiere el módulo WebAssembly compilado
npm run test:e2e    # Playwright contra la versión compilada
npm run screenshots # regenera las imágenes de docs/ (inglés) y docs/es/ (español) desde el servidor de vista previa
```

## Estructura

```
core/       reglas: bitboards, ataques (magic bitboards), posición, generador legal, fin de partida
engines/    los diez motores, evaluación clásica y evolutiva, tabla de transposición, explicadores
nn/         inferencia NNUE y ResNet
bindings/   interfaz embind para WebAssembly
cli/        chess_cli: perft, search, match, eval, datagen, evolve, tournament, chess960, analyze, facts,
            calibrate, puzzles
tests/      tests del núcleo y de los motores (C++)
training/   scripts de entrenamiento en PyTorch
nets/       redes entrenadas (embebidas en el binario al compilar)
web/        interfaz en TypeScript + Vite; web/tests con los tests unitarios y de extremo a extremo
```

## Créditos

Piezas «cburnett» de Colin M. L. Burnett (GPLv2+ / CC BY-SA 3.0), vía lichess. Nombres de aperturas de
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0), convertidos en una
tabla de posiciones con `npm run openings`.

## Licencia

Copyright (c) 2026 Daniel Robles Ruiz

KnightMind se distribuye bajo la [Licencia Pública General Affero de GNU, solo versión 3](LICENSE)
(`AGPL-3.0-only`). Los recursos de terceros conservan sus propias licencias (ver Créditos).
