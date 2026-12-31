<p align="center"><img src="web/public/icons/icon-192.png" width="72" alt=""></p>

<h1 align="center">KnightMind</h1>

<p align="center"><strong>Diez motores de ajedrez. Una posición. Diez formas de pensar.</strong><br><a href="README.md">English</a> · <b>Español</b></p>

<p align="center"><a href="https://100499164.github.io/KnightMind_chess-engine-lab/#/jugar">▶ Jugar</a> &nbsp;·&nbsp; <a href="https://100499164.github.io/KnightMind_chess-engine-lab/#/motores">Motores</a> &nbsp;·&nbsp; <a href="https://100499164.github.io/KnightMind_chess-engine-lab/#/analisis">Análisis</a> &nbsp;·&nbsp; <a href="https://100499164.github.io/KnightMind_chess-engine-lab/#/puzles">Problemas</a></p>

<a href="https://100499164.github.io/KnightMind_chess-engine-lab/"><img src="docs/es/screenshot.png" alt="Partida entre motores en la portada" width="100%"></a>

¿Por qué acepta Greedy un peón envenenado? ¿Qué gana una red neuronal cuando tiene tiempo para buscar? Juega una posición, sigue los cálculos del motor y prueba la jugada que se le escapó.

Escribí los diez motores en **C++20** y los compilé a **WebAssembly**. Se ejecutan en tu navegador, incluso sin conexión después de la primera visita.

[Recorrido](#recorrido) · [Torneo](#torneo) · [Inicio rápido](#inicio-rápido) · [Arquitectura](#arquitectura) · [Entrenamiento](#entrenamiento) · [Pruebas](#pruebas)

## Recorrido

<p align="center"><img src="docs/es/play.png" alt="Análisis en directo" width="48%"> <img src="docs/es/review.png" alt="Revisión de partida" width="48%"></p>

<p align="center">Análisis en directo &nbsp; / &nbsp; Revisión de partida</p>

<p align="center"><img src="docs/es/explainer.png" alt="Búsqueda paso a paso" width="48%"> <img src="docs/es/puzzles.png" alt="Táctica" width="48%"></p>

<p align="center">Búsqueda paso a paso &nbsp; / &nbsp; Táctica</p>

- **Juega** con reloj, prepara una partida de Chess960 o juega a ciegas con las jugadas narradas.
- **Analiza** un PGN con NNUE. Repite los errores y compara las dos mejores líneas.
- **Entrena** con 300 problemas extraídos de partidas entre motores, por tema y dificultad.

<details>
<summary><strong>Ver la introducción y la selección de rival</strong></summary>

<img src="docs/es/intro.webp" alt="KnightMind" width="100%">

<img src="docs/es/setup.png" alt="Nueva partida" width="100%">

</details>

<details>
<summary><strong>Modos de juego y controles</strong></summary>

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
- **Humano contra motor** o **motor contra motor**, con panel de análisis en directo: evaluación,
  profundidad, nodos/s, línea principal, flechas de la mejor jugada y gráfica de la partida.
- **Tablero hecho a mano**: arrastrar y soltar o clic-clic, animaciones, promoción, cinco temas, sonidos
  sintetizados con WebAudio, historial navegable, exportar PGN/FEN y diseño adaptable a móvil.

</details>

<details>
<summary><strong>Análisis y ejemplos guiados</strong></summary>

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

</details>

<details>
<summary><strong>Motores, interfaz y juego sin conexión</strong></summary>

- **Diez motores propios** con una interfaz común (`engines/engine.h`), ordenados por el Elo que sacan
  en un **torneo todos contra todos** (`chess_cli tournament`).
- **Redes neuronales entrenadas por mí** con PyTorch e **inferidas con código C++ propio** (sin ONNX ni
  TensorFlow en tiempo de ejecución): una NNUE cuantizada en int16 con acumulador incremental y una red
  residual convolucional de política y valor.
- **Una evaluación evolucionada**: 45 pesos que un algoritmo genético en C++ (`chess_cli evolve`) ajusta
  desde valores aleatorios hasta jugar a la par de la evaluación escrita a mano.
- **KnightMind, la mascota**: un caballo robot dibujado en SVG con ocho expresiones. Presenta la web con una
  intro animada, se apoya en el tablero de la portada (sus ojos siguen al ratón y habla si le haces clic), comenta en directo la partida entre motores
  y te acompaña en la tuya: piensa cuando piensa el motor, avisa de los errores grandes, se le enciende la
  bombilla con las pistas y celebra o se lamenta al final.
- **En español y en inglés**: diccionarios tipados con la misma forma comprobada por TypeScript,
  incluidas las fichas de los motores y la voz y la notación del modo a ciegas.
- **Interfaz editorial**: página de inicio con una partida en directo entre dos motores, una ficha por
  motor con su algoritmo y sus cifras, y la clasificación del torneo con un diagrama por motor.
- **Núcleo de reglas verificado con perft**, con bitboards y magic bitboards, también en Chess960.
- **App instalable que funciona sin conexión** (PWA): un service worker escrito a mano guarda la web
  entera, motores y redes incluidos, en la primera visita.

</details>

## Torneo

Torneo todos contra todos con `chess_cli tournament`: 30 partidas por emparejamiento
(1350 en total) a 1000 ms por jugada, desde aperturas aleatorias de 6 medias jugadas que se juegan con
ambos colores. El Elo se estima por máxima verosimilitud (Bradley-Terry) y es relativo: el motor aleatorio
vale 0, así que no es comparable con el Elo FIDE.

> **NNUE ganó 27 de 30 partidas contra Alpha-Beta.** Los dos usan la misma búsqueda. Solo cambia la evaluación.

| Motor | Elo | Puntos |
|:--|--:|--:|
| [NNUE](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/nnue) | 1730 | 262,5 |
| [Evolutivo](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/evolved) | 1422 | 218 |
| [Alpha-Beta](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/alphabeta) | 1388 | 212 |
| [Cazamates](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/pns) | 1343 | 204 |
| [AlphaZero-lite](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/alphazero) | 934 | 133 |
| [MCTS](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/mcts) | 894 | 126 |
| [Minimax](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/minimax) | 726 | 96,5 |
| [Intuición](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/policy) | 511 | 62 |
| [Greedy](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/greedy) | 302 | 33,5 |
| [Aleatorio](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/random) | 0 | 2,5 |

<details>
<summary><strong>Cómo elige cada motor su jugada</strong></summary>

**1. NNUE** · Red neuronal + Alpha-Beta · 97,2 %

La búsqueda alfa-beta con una red NNUE 768→2×256→1 (SCReLU) en lugar de la evaluación clásica.

**2. Evolutivo** · Algoritmo genético + Alpha-Beta · 80,7 %

La búsqueda de Alpha-Beta con una evaluación de 45 pesos que no ha ajustado nadie: los ha encontrado la evolución partiendo de pesos aleatorios.

**3. Alpha-Beta** · Búsqueda moderna · 78,5 %

Negamax PVS, profundización iterativa, ventanas de aspiración, quiescencia, tabla de transposición, null move, LMR, poda de futilidad, killers e historial.

**4. Cazamates** · Proof-Number Search · 75,6 %

Búsqueda best-first sobre un árbol Y-O que *demuestra* mates forzados (Allis, 1994); si no encuentra ninguno, juega con Alpha-Beta.

**5. AlphaZero-lite** · Red neuronal + MCTS · 49,3 %

MCTS PUCT guiado por una ResNet de política y valor (6 bloques × 64 filtros) en lugar de simulaciones aleatorias. Evalúa cientos de posiciones por segundo en vez de millones.

**6. MCTS** · Monte Carlo Tree Search · 46,7 %

UCT con cientos de miles de simulaciones cortas semialeatorias; árbol asimétrico.

**7. Minimax** · Búsqueda exhaustiva · 35,7 %

Minimax puro sin podas a profundidad fija: el árbol crece como b^d y sufre el efecto horizonte.

**8. Intuición** · Red neuronal sin búsqueda · 23 %

Juega la jugada favorita de la política de la ResNet de AlphaZero-lite, con una sola evaluación. Separa lo que sabe la red de lo que aporta la búsqueda.

**9. Greedy** · Heurística a 1 jugada · 12,4 %

Da mate si puede y si no captura la pieza más valiosa, sin mirar la respuesta.

**10. Aleatorio** · Azar · 0,9 %

Elige cualquier jugada legal.

</details>

<details>
<summary><strong>Duelos directos y el experimento NNUE-XL</strong></summary>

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

</details>

## Inicio rápido

Requisitos: CMake ≥ 3.20, un compilador C++20 (clang, GCC o MSVC), [Emscripten](https://emscripten.org)
para la web, Node.js y, para entrenar, Python con PyTorch.

Ejecuta estos comandos desde la raíz del repositorio en Bash con Ninja y el SDK de Emscripten activo.

### 1. Compila WebAssembly

```bash
emcmake cmake -S . -B \
  build-wasm -G Ninja \
  -DCMAKE_BUILD_TYPE=Release
cmake --build build-wasm
```

### 2. Arranca la web

```bash
cd web
npm ci
npm run dev
```

Abre la dirección local que muestra Vite.

<details>
<summary><strong>Compilación nativa y pruebas de C++</strong></summary>

```bash
cmake -S . -B build -G \
  Ninja \
  -DCMAKE_BUILD_TYPE=Release
cmake --build build
ctest --test-dir build \
  --output-on-failure
```

</details>

<details>
<summary><strong>Ejemplos de línea de comandos</strong></summary>

Usa `chess_cli` de la compilación nativa y sustituye los ejemplos de FEN por una posición completa.

119 060 324 nodos

```bash
chess_cli perft 6
```

Análisis con cualquier motor

```bash
chess_cli search nnue \
  --movetime 2000 --fen \
  "..."
```

```bash
chess_cli match nnue \
  alphabeta --games 40 \
  --movetime 100
```

Evaluación clásica, NNUE y evolutiva

```bash
chess_cli eval \
  "r3k2r/p1ppqpb1/..."
```

FEN de la posición Chess960 nº 518

```bash
chess_cli chess960 518
```

Escalera Elo → web/src/data/results.json

```bash
chess_cli tournament \
  --games 30 --movetime \
  1000
```

Mejor y segunda mejor jugada, en JSON

```bash
chess_cli analyze \
  --movetime 1000 --fen \
  "..."
```

Hechos de una jugada: piezas colgando, horquillas…

```bash
chess_cli facts e2e4 --fen \
  "..."
```

Precisión del análisis → recta de Elo, web/src/data/accuracy-elo.json

```bash
chess_cli calibrate \
  --games 16 --movetime \
  100
```

Saca problemas → web/src/data/puzzles.json

```bash
chess_cli puzzles --count \
  300
```

El rendimiento estimado del análisis sale de `chess_cli calibrate`: cada motor juega contra sí mismo,
NNUE analiza las partidas con las mismas fórmulas que la web y se ajusta una recta entre la precisión en
posiciones disputadas (20–80 % de ganar) y el Elo del torneo (r = 0,93). Es un Elo relativo a este
laboratorio, no de FIDE.

</details>

## Arquitectura

**Interfaz TypeScript** → **Web Worker** → **Motores C++**

El tablero valida las jugadas mientras un proceso de trabajo busca la mejor respuesta. Python entrena las redes. El navegador solo necesita los pesos resultantes.

<details>
<summary><strong>Cómo funcionan los dos módulos WebAssembly</strong></summary>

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

</details>

<details>
<summary><strong>Directorios del proyecto</strong></summary>

- [`core/`](core/) · reglas: bitboards, ataques (magic bitboards), posición, generador legal, fin de partida
- [`engines/`](engines/) · los diez motores, evaluación clásica y evolutiva, tabla de transposición, explicadores
- [`nn/`](nn/) · inferencia NNUE y ResNet
- [`bindings/`](bindings/) · interfaz embind para WebAssembly
- [`cli/`](cli/) · chess_cli: perft, search, match, eval, datagen, evolve, tournament, chess960, analyze, facts, calibrate, puzzles
- [`tests/`](tests/) · tests del núcleo y de los motores (C++)
- [`training/`](training/) · scripts de entrenamiento en PyTorch
- [`nets/`](nets/) · redes entrenadas (embebidas en el binario al compilar)
- [`web/`](web/) · interfaz en TypeScript + Vite; web/tests con los tests unitarios y de extremo a extremo

</details>

## Entrenamiento

NNUE aprende a evaluar posiciones. AlphaZero-lite predice jugadas y su valor. Evolutivo ajusta 45 pesos mediante torneos entre individuos de cada generación.

<details>
<summary><strong>Autojuego, diseño de las redes y comandos de entrenamiento</strong></summary>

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
chess_cli datagen --out \
  training/data/positions.bin \
  --games 80000 --threads \
  23 --nodes 8000
python \
  training/nnue_train.py \
  --data \
  training/data/positions.bin \
  --out nets/default.nnue
chess_cli datagen --format \
  policy --out \
  training/data/policy.bin \
  --games 60000 --threads \
  22
python \
  training/az_train.py \
  --data \
  training/data/policy.bin \
  --out nets/default.az
chess_cli evolve --pop 48 \
  --gens 200 --games 6 \
  --nodes 2500 --out \
  nets/evolved.txt --log \
  web/src/data/evolution.json
```

</details>

## Pruebas

Desde `web/`, después de compilar WebAssembly e instalar las dependencias. Las pruebas locales de navegador usan Google Chrome.

```bash
npm test
npm run build
npm run test:e2e
```

<details>
<summary><strong>Cobertura de pruebas e integración continua</strong></summary>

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

Ejecuta `npm run screenshots` con el servidor de vista previa para actualizar las dos galerías.

</details>

## Créditos

Piezas «cburnett» de Colin M. L. Burnett (GPLv2+ / CC BY-SA 3.0), vía lichess. Nombres de aperturas de
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0), convertidos en una
tabla de posiciones con `npm run openings`.

## Licencia

<a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL%20v3-16837c" alt="AGPL v3"></a>

Copyright (c) 2026 Daniel Robles Ruiz

KnightMind se distribuye bajo la [Licencia Pública General Affero de GNU, solo versión 3](LICENSE)
(`AGPL-3.0-only`). Los recursos de terceros conservan sus propias licencias (ver Créditos).

<p align="center"><a href="#knightmind">↑ Volver arriba</a></p>
