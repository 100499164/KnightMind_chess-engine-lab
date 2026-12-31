# ♞ KnightMind · chess engine lab

[![CI](https://github.com/100499164/ChessEngine/actions/workflows/ci.yml/badge.svg)](https://github.com/100499164/ChessEngine/actions/workflows/ci.yml)
[![Deploy](https://github.com/100499164/ChessEngine/actions/workflows/deploy.yml/badge.svg)](https://github.com/100499164/ChessEngine/actions/workflows/deploy.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL%20v3-22d3ee.svg)](LICENSE)

**English** · [Español](README.es.md)

Play chess in your browser against **ten engines written from scratch in C++**, each built on a different
technique: from a random move to an alpha-beta search with an NNUE neural network, an AlphaZero-style
MCTS, a search that *proves* mates and an evaluation discovered by a genetic algorithm. The engines are
compiled to **WebAssembly** and run in a Web Worker, so everything happens in the browser, with no server.

**[▶ Play online](https://100499164.github.io/ChessEngine/)** · installable as an app, works offline

![The intro: lasers trace the board, the engines' Elo ladder rises, a few moves are played and KnightMind appears](docs/intro.webp)

![Home page with a live game between two engines](docs/screenshot.png)

## Features

- **Ten home-made engines** behind a common interface (`engines/engine.h`), ranked by the Elo they earn
  in a **round-robin tournament** (`chess_cli tournament`).
- **Neural networks I trained** with PyTorch and **run with my own C++ inference code** (no ONNX or
  TensorFlow at runtime): an int16-quantised NNUE with an incremental accumulator, and a convolutional
  residual policy and value network.
- **An evolved evaluation**: 45 weights that a genetic algorithm in C++ (`chess_cli evolve`) tunes from
  random values until it plays on par with the hand-written evaluation.
- **Game options**: every visual aid can be turned on separately (evaluation bar, arrows, analysis,
  graph, legal moves, last move, coordinates); takebacks allowed or not; limited hints; a **clock**
  with Fischer increment and loss on time; any starting position from FEN; **training positions** with a
  goal; and **Chess960**. The new game dialog shows the chosen rival with its signature diagram, a sample
  board that reacts to the aids you switch on and the position you will start from, and it remembers
  your last choice.
- **Games that don't get lost**: the game in progress is saved in the browser and comes back after a
  reload, and it pauses while you are on another page. You can resign (with a second click to confirm)
  or stop an engine match, and the exported PGN records how the game ended.
- **Blindfold mode**: no board and no move list. The engine announces its move as text and aloud (Web
  Speech) and you type yours in Spanish or English algebraic notation, with autocompletion, warnings
  for illegal or ambiguous moves, and square queries as a hint.
- **Game review**: paste a PGN or review the game you just played. NNUE finds the best and the
  second-best move in every position (a root-move exclusion search tells whether a move was the only
  good one), and C++ extracts the facts of each move: captures, pieces left hanging (static exchange
  evaluation), forks, sacrifices, mates. From that, every move gets a class (brilliant, great, best,
  excellent, good, book, forced, inaccuracy, mistake, miss, blunder) with its own icon on the board and
  a sentence explaining why. Openings are named from the lichess list, the engine line can be played on
  the board, buttons jump between key moments, the summary gives accuracy by phase and a performance
  estimate, and every mistake can be **retried** on the board.
- **Tactical puzzles**: 300 puzzles mined from games between the engines (`chess_cli puzzles`), each
  solution checked move by move by NNUE so every move is the only good one. Theme and difficulty
  filters, a rating that moves like Elo, and a streak kept in the browser.
- **"Watch it think", a guided walkthrough on all ten engine pages**: numbered steps narrated by the
  mascot with numbers from the position on the board, a timeline to play or scrub through them, and a
  board that can be changed by playing a move. The data comes from separate C++ tracers
  (`engines/explain.cpp`): Random's die and what it costs, Greedy's material count and the reply it never
  sees, Intuition's input planes and policy, the full minimax tree with values climbing back up, alpha-beta
  cut-offs and move ordering, the four MCTS phases and how its visits converge, AlphaZero's PUCT (Q + U)
  against the priors, Mate Hunter's proof and disproof numbers, the evolved evaluation term by term
  and what each piece is worth to the NNUE.
- **In English and Spanish**: typed dictionaries whose shapes TypeScript checks against each other,
  covering the engine pages and the blindfold voice and notation too.
- **KnightMind, the mascot**: a robot knight drawn in SVG with eight expressions. It introduces the site
  with an animated intro, leans on the home-page board (its eyes follow the mouse and it talks when you
  click it), commentates the live engine game and keeps you company in yours: it thinks while the engine
  thinks, flags big mistakes, lights up a bulb for hints and celebrates or sulks at the end.
- **Human vs engine** or **engine vs engine**, with a live analysis panel: evaluation, depth, nodes per
  second, principal variation, best-move arrows and a game graph.
- **Editorial interface**: a home page with a live game between two engines, a page per engine with its
  algorithm and its numbers, and the tournament standings with a diagram for each engine.
- **Hand-made board**: drag and drop or click-click, animations, promotion, five themes, sounds
  synthesised with WebAudio, a navigable move list, PGN/FEN export and a responsive layout.
- **A rules core verified with perft**, built on bitboards and magic bitboards, Chess960 included.
- **An installable app that works offline** (PWA): a hand-written service worker stores the whole site,
  engines and networks included, on the first visit.

![Engine vs engine game with live analysis](docs/play.png)

![Reviewing the Opera game: Morphy's queen sacrifice, classed as brilliant, with its icon on the board, the explanation and the summary](docs/review.png)

![The puzzles page](docs/puzzles.png)

![Greedy's walkthrough: it takes the pawn on d5 with the queen, thinking it wins one pawn, and misses the recapture that leaves it eight and a half pawns down](docs/explainer.png)

## The engines

| Engine | Technique | How it thinks |
|---|---|---|
| **Random** | Chance | Picks any legal move. |
| **Greedy** | One-ply heuristic | Mates if it can, otherwise captures the most valuable piece, without looking at the reply. |
| **Intuition** | Neural network, no search | Plays the favourite move of AlphaZero-lite's ResNet policy after a single evaluation. It separates what the network knows from what the search adds. |
| **Minimax** | Exhaustive search | Plain minimax with no pruning at a fixed depth: the tree grows as b^d and suffers from the horizon effect. |
| **MCTS** | Monte Carlo Tree Search | UCT with hundreds of thousands of short semi-random simulations; an asymmetric tree. |
| **AlphaZero-lite** | Neural network + MCTS | PUCT MCTS guided by a policy and value ResNet (6 blocks × 64 filters) instead of random simulations. It evaluates hundreds of positions per second instead of millions. |
| **Mate Hunter** | Proof-Number Search | Best-first search over an AND-OR tree that *proves* forced mates (Allis, 1994); when it finds none, it plays with Alpha-Beta. |
| **Evolved** | Genetic algorithm + Alpha-Beta | Alpha-Beta's search with a 45-weight evaluation nobody tuned: evolution found it, starting from random weights. |
| **Alpha-Beta** | Modern search | PVS negamax, iterative deepening, aspiration windows, quiescence, transposition table, null move, LMR, futility pruning, killers and history. |
| **NNUE** | Neural network + Alpha-Beta | The alpha-beta search with a 768→2×256→1 (SCReLU) NNUE in place of the classical evaluation. |

### The Elo ladder

Round robin with `chess_cli tournament`: 30 games per pairing (1350 in total) at 1000 ms per move, from
random 6-ply openings played with both colours. Elo is estimated by maximum likelihood (Bradley-Terry)
and is relative: the random engine is worth 0, so it cannot be compared with FIDE Elo.

| # | Engine | Elo | Points | % |
|---|---|---|---|---|
| 1 | **NNUE** | 1730 | 262.5 / 270 | 97.2% |
| 2 | **Evolved** | 1422 | 218 / 270 | 80.7% |
| 3 | **Alpha-Beta** | 1388 | 212 / 270 | 78.5% |
| 4 | **Mate Hunter** | 1343 | 204 / 270 | 75.6% |
| 5 | **AlphaZero-lite** | 934 | 133 / 270 | 49.3% |
| 6 | **MCTS** | 894 | 126 / 270 | 46.7% |
| 7 | **Minimax** | 726 | 96.5 / 270 | 35.7% |
| 8 | **Intuition** | 511 | 62 / 270 | 23% |
| 9 | **Greedy** | 302 | 33.5 / 270 | 12.4% |
| 10 | **Random** | 0 | 2.5 / 270 | 0.9% |

What the head-to-head results say:

- **NNUE dominates**: +27 =0 −3 against classical Alpha-Beta with exactly the same search. Only the
  evaluation changes, learnt in three rounds of self-play.
- **Evolution beats the hand-written evaluation**: Evolved beats classical Alpha-Beta +14 =8 −8,
  starting from random weights.
- **Search is what makes the network strong**: Intuition, the same AlphaZero-lite network without a
  tree, loses +0 =0 −30 against it.
- **AlphaZero-lite beats classical MCTS** (+15 =4 −11), because the network replaces the simulations,
  but falls to alpha-beta search (+0 =1 −29): on a CPU it evaluates about 500 positions per second
  against alpha-beta's millions. The original AlphaZero made up for that gap with TPUs.
- **Mate Hunter** gives up some strength against Alpha-Beta (+6 =12 −12) by spending half its time
  looking for mates, but the ones it finds it plays with certainty: it proves the training positions'
  mate in 3 with 192 nodes, where Alpha-Beta needs 23,285.

An experiment that never shipped: an **NNUE-XL** (king buckets, 2 × 512 neurons and 8 output heads)
fitted the training data better, but at fixed depth it drew with the small NNUE and, being slower per
node (3 MB of weights against 386 KB), lost with 31% at equal time, even when trained on all 25.5 M
positions. Its lower validation error most likely came from memorising positions from the same games,
which fell on both sides of the random split.

![Choosing an opponent](docs/setup.png)

## Architecture

```
                 ┌──────────────── browser ──────────────────┐
                 │                                           │
  TypeScript     │  UI (board, panels)   ◄──postMessage──►  Web Worker
  (Vite)         │        │                                  │
                 │   rules (WASM)                       engines (WASM)
                 └────────┼──────────────────────────────────┼┘
                          │          embind (JSON)           │
  C++20          ┌────────▼──────────────────────────────────▼┐
                 │ core/     bitboards, magics, legal movegen, FEN, Zobrist, SAN
                 │ engines/  random · greedy · policy · minimax · mcts · alphazero · pns ·
                 │           evolved · alphabeta · nnue · explainers
                 │ nn/       NNUE (int16) and ResNet (float, NHWC, SIMD) inference
                 └────────────────────────────────────────────┘
                          ▲ weights embedded in the binary
  Python         ┌────────┴───────────────────────────────────┐
  (PyTorch)      │ training/  nnue_train.py · az_train.py     │◄── chess_cli datagen (self-play)
                 └────────────────────────────────────────────┘
                 ┌────────────────────────────────────────────┐
  C++            │ chess_cli evolve → nets/evolved.txt        │    genetic algorithm
                 └────────────────────────────────────────────┘
```

- The **rules** run on the main thread (legal moves, SAN, game end) and the **engines** in a Web
  Worker, because search blocks. Cancelling a search means terminating the worker and starting another.
- The same bindings are compiled **twice**: a light rules-only module (171 KB, 68 KB gzipped) for the
  main thread and the full one, with the engines and their networks (1.7 MB), for the worker. Together
  with precomputed magic numbers, this took the play page from 46 to 87 in Lighthouse's mobile
  performance score.
- The **networks** are turned into byte arrays at build time (`cmake/embed.cmake`), so the `.wasm`
  already carries them. With 128-bit SIMD, inference in the browser runs at close to native speed.
- The **interface language** is chosen once per page load (the visitor's saved choice, otherwise English) and
  every module reads its texts from a typed dictionary; switching language saves it and reloads.

## Training

The whole pipeline is home-made, with no external data:

1. **Data generation** (`chess_cli datagen`): the engine plays itself in parallel (24 threads) from
   random openings and stores positions with the search score and the final result.
2. **NNUE** (`training/nnue_train.py`): 768 inputs (piece × square per perspective), a 256-neuron layer
   per side and an SCReLU output. Target: a blend of the evaluation and the result (WDL). It is exported
   quantised (int16), and PyTorch/C++ parity is checked with `--check-fen`.
   - Round 1: 7.7 M positions from classical Alpha-Beta → on par with its teacher.
   - Round 2: +7.8 M positions played by the NNUE itself → ≈ +137 Elo over classical Alpha-Beta.
   - Round 3: +10 M positions from the round-2 NNUE at 20,000 nodes per move → 71.5% against round 2
     over 100 games at 400 ms (≈ +160 Elo).
3. **AlphaZero-lite** (`training/az_train.py`): a 529 k-parameter ResNet trained with supervision on
   8 M positions (policy = the move the search chose, value = result + evaluation). The policy matches
   the engine's move in 41.7% of validation positions.
4. **Evolved** (`chess_cli evolve`): 48 random genomes of 45 weights (middlegame and endgame material,
   piece-square table scale, pawn structure, rooks, mobility, king safety). In each of 200 generations,
   every genome plays short games at 2,500 nodes per move against six random opponents from the
   population. Tournament selection, uniform crossover, cooling Gaussian mutation and elitism. Every 10
   generations the best genome is measured against the classical evaluation: it starts at 28% and ends
   around 55%, with sensible piece values (P 134 · N 517 · B 565 · R 675 · Q 1393) nobody told it.

```bash
chess_cli datagen --out training/data/positions.bin --games 80000 --threads 23 --nodes 8000
python training/nnue_train.py --data training/data/positions.bin --out nets/default.nnue
chess_cli datagen --format policy --out training/data/policy.bin --games 60000 --threads 22
python training/az_train.py --data training/data/policy.bin --out nets/default.az
chess_cli evolve --pop 48 --gens 200 --games 6 --nodes 2500 --out nets/evolved.txt --log web/src/data/evolution.json
```

## Build and run

Requirements: CMake ≥ 3.20, a C++20 compiler (clang, GCC or MSVC), [Emscripten](https://emscripten.org)
for the web, Node.js and, for training, Python with PyTorch.

```bash
# Native tools and tests
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
ctest --test-dir build --output-on-failure

# WebAssembly module (written to web/src/wasm)
emcmake cmake -S . -B build-wasm -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build-wasm

# Web
cd web && npm install && npm run dev
```

### Command-line tool

```bash
chess_cli perft 6                                   # 119,060,324 nodes
chess_cli search nnue --movetime 2000 --fen "..."   # analysis with any engine
chess_cli match nnue alphabeta --games 40 --movetime 100
chess_cli eval "r3k2r/p1ppqpb1/..."                 # classical, NNUE and evolved evaluation
chess_cli chess960 518                              # FEN of Chess960 position no. 518
chess_cli tournament --games 30 --movetime 1000     # Elo ladder → web/src/data/results.json
chess_cli analyze --movetime 1000 --fen "..."       # best and second-best move, as JSON
chess_cli facts e2e4 --fen "..."                    # facts of a move: hanging pieces, forks, sacrifices…
chess_cli calibrate --games 16 --movetime 100       # review accuracy → Elo line, web/src/data/accuracy-elo.json
chess_cli puzzles --count 300                       # mine puzzles → web/src/data/puzzles.json
```

The performance estimate in the review comes from `chess_cli calibrate`: every engine plays itself, NNUE
reviews the games with the web's formulas, and a line is fitted from accuracy in contested positions
(20–80 % to win) to tournament Elo (r = 0.93). It is a rating relative to this lab, not a FIDE one.

## Tests

- **Perft** on chessprogramming.org's six reference positions (castling, en passant, promotions, pins)
  and five Chess960 positions, incremental Zobrist hash consistency, FEN (X-FEN and Shredder-FEN), SAN
  and game end.
- **Engines**: all return legal moves without altering the position and find known mates; Mate Hunter
  proves mates in 1, 3 and 5 plies with their exact length and "proves" nothing in the starting position.
- **NNUE**: the incremental accumulator matches a full recomputation exactly over thousands of random
  positions.
- **Explainers**: the alpha-beta tree gives the same value as minimax and the full minimax tree prunes
  nothing, move ordering changes the nodes visited, Greedy's blind spot is found, the evolved terms add
  up exactly to its evaluation, the proof-number tracer proves a mate in 2 with its three plies (and
  nothing from the starting position), PUCT visits match its simulations, and the MCTS snapshots and NNUE
  contributions are consistent.
- **Review facts**: static exchange values, a hanging queen, a knight fork, a Greek-gift sacrifice (and a
  plain trade that is not one), and a search with excluded root moves that never returns them.
- **Web unit tests (Vitest)**: blindfold Spanish and English notation, the clock with fake timers,
  option persistence, tournament results, PGN parsing, move classification (one case per class),
  move explanations, opening lookup, the performance estimate, puzzle rating and selection, and
  dictionaries with the same shape in both languages.
- **Web end-to-end tests (Playwright)**: intro, navigation, game options, hints, takebacks, loss on time
  with a fake clock, blindfold mode with fake speech, Chess960 castling by dragging, game review (the
  Opera game's book moves and brilliant queen sacrifice, the engine line, retrying a missed mate),
  puzzles solved by clicking, explainers, mobile overflow on every page, an **offline** game, not a single Spanish word with an
  English browser, and an **axe** accessibility audit (WCAG 2.1 AA) of every page in both languages. Any
  console error fails the test.
- **CI** with GitHub Actions: native tests; WebAssembly build, web unit and end-to-end tests; a
  **Lighthouse** audit of every page that fails the build below 100 in accessibility, 95 in best
  practices and SEO, or 90 in performance; and automatic deployment to GitHub Pages.

```bash
cd web
npm test            # unit tests
npm run build       # needs the compiled WebAssembly module
npm run test:e2e    # Playwright against the built site
npm run screenshots # regenerates the images in docs/ (English) and docs/es/ (Spanish) from the preview server
```

## Layout

```
core/       rules: bitboards, attacks (magic bitboards), position, legal generator, game end
engines/    the ten engines, classical and evolved evaluation, transposition table, explainers
nn/         NNUE and ResNet inference
bindings/   embind interface for WebAssembly
cli/        chess_cli: perft, search, match, eval, datagen, evolve, tournament, chess960, analyze, facts,
            calibrate, puzzles
tests/      core and engine tests (C++)
training/   PyTorch training scripts
nets/       trained networks (embedded in the binary at build time)
web/        TypeScript + Vite interface; web/tests holds the unit and end-to-end tests
```

## Credits

"cburnett" pieces by Colin M. L. Burnett (GPLv2+ / CC BY-SA 3.0), via lichess. Opening names from
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0), turned into a
position table by `npm run openings`.

## License

Copyright (c) 2026 Daniel Robles Ruiz

KnightMind is licensed under the [GNU Affero General Public License, version 3 only](LICENSE)
(`AGPL-3.0-only`). Third-party assets retain their own licenses (see Credits).
