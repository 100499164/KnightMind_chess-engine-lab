<p align="center"><img src="web/public/icons/icon-192.png" width="72" alt=""></p>

<h1 align="center">KnightMind</h1>

<p align="center"><strong>Ten chess engines. One position. Ten ways to think.</strong><br><b>English</b> · <a href="README.es.md">Español</a></p>

<p align="center"><a href="https://100499164.github.io/KnightMind_chess-engine-lab/#/jugar">▶ Play</a> &nbsp;·&nbsp; <a href="https://100499164.github.io/KnightMind_chess-engine-lab/#/motores">Engines</a> &nbsp;·&nbsp; <a href="https://100499164.github.io/KnightMind_chess-engine-lab/#/analisis">Review</a> &nbsp;·&nbsp; <a href="https://100499164.github.io/KnightMind_chess-engine-lab/#/puzles">Puzzles</a></p>

<a href="https://100499164.github.io/KnightMind_chess-engine-lab/"><img src="docs/screenshot.png" alt="A live engine match on the home page" width="100%"></a>

Why does Greedy take a poisoned pawn? Can a neural network find a better move with time to search? Play a position, follow the engine’s calculations and try the move it missed.

I wrote all ten engines in **C++20** and compiled them to **WebAssembly**. They run in your browser, even offline after the first visit.

[Tour](#tour) · [Tournament](#tournament) · [Quick start](#quick-start) · [Architecture](#architecture) · [Training](#training) · [Tests](#tests)

## Tour

<p align="center"><img src="docs/play.png" alt="Live analysis" width="48%"> <img src="docs/review.png" alt="Game review" width="48%"></p>

<p align="center">Live analysis &nbsp; / &nbsp; Game review</p>

<p align="center"><img src="docs/explainer.png" alt="Step-by-step search" width="48%"> <img src="docs/puzzles.png" alt="Tactics" width="48%"></p>

<p align="center">Step-by-step search &nbsp; / &nbsp; Tactics</p>

- **Play** with a clock, set up Chess960 or play blindfold with spoken moves.
- **Review** a PGN with NNUE. Retry mistakes and compare the two best lines.
- **Train** on 300 puzzles mined from engine games, filtered by theme and difficulty.

<details>
<summary><strong>Watch the intro and choose an opponent</strong></summary>

<img src="docs/intro.webp" alt="KnightMind" width="100%">

<img src="docs/setup.png" alt="Game setup" width="100%">

</details>

<details>
<summary><strong>Game modes and controls</strong></summary>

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
- **Human vs engine** or **engine vs engine**, with a live analysis panel: evaluation, depth, nodes per
  second, principal variation, best-move arrows and a game graph.
- **Hand-made board**: drag and drop or click-click, animations, promotion, five themes, sounds
  synthesised with WebAudio, a navigable move list, PGN/FEN export and a responsive layout.

</details>

<details>
<summary><strong>Analysis and guided examples</strong></summary>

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

</details>

<details>
<summary><strong>Engines, interface and offline play</strong></summary>

- **Ten home-made engines** behind a common interface (`engines/engine.h`), ranked by the Elo they earn
  in a **round-robin tournament** (`chess_cli tournament`).
- **Neural networks I trained** with PyTorch and **run with my own C++ inference code** (no ONNX or
  TensorFlow at runtime): an int16-quantised NNUE with an incremental accumulator, and a convolutional
  residual policy and value network.
- **An evolved evaluation**: 45 weights that a genetic algorithm in C++ (`chess_cli evolve`) tunes from
  random values until it plays on par with the hand-written evaluation.
- **KnightMind, the mascot**: a robot knight drawn in SVG with eight expressions. It introduces the site
  with an animated intro, leans on the home-page board (its eyes follow the mouse and it talks when you
  click it), commentates the live engine game and keeps you company in yours: it thinks while the engine
  thinks, flags big mistakes, lights up a bulb for hints and celebrates or sulks at the end.
- **In English and Spanish**: typed dictionaries whose shapes TypeScript checks against each other,
  covering the engine pages and the blindfold voice and notation too.
- **Editorial interface**: a home page with a live game between two engines, a page per engine with its
  algorithm and its numbers, and the tournament standings with a diagram for each engine.
- **A rules core verified with perft**, built on bitboards and magic bitboards, Chess960 included.
- **An installable app that works offline** (PWA): a hand-written service worker stores the whole site,
  engines and networks included, on the first visit.

</details>

## Tournament

Round robin with `chess_cli tournament`: 30 games per pairing (1350 in total) at 1000 ms per move, from
random 6-ply openings played with both colours. Elo is estimated by maximum likelihood (Bradley-Terry)
and is relative: the random engine is worth 0, so it cannot be compared with FIDE Elo.

> **NNUE won 27 of 30 games against Alpha-Beta.** Both engines use the same search. Only the evaluation changes.

| Engine | Elo | Score |
|:--|--:|--:|
| [NNUE](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/nnue) | 1730 | 262.5 |
| [Evolved](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/evolved) | 1422 | 218 |
| [Alpha-Beta](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/alphabeta) | 1388 | 212 |
| [Mate Hunter](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/pns) | 1343 | 204 |
| [AlphaZero-lite](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/alphazero) | 934 | 133 |
| [MCTS](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/mcts) | 894 | 126 |
| [Minimax](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/minimax) | 726 | 96.5 |
| [Intuition](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/policy) | 511 | 62 |
| [Greedy](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/greedy) | 302 | 33.5 |
| [Random](https://100499164.github.io/KnightMind_chess-engine-lab/#/motores/random) | 0 | 2.5 |

<details>
<summary><strong>How each engine chooses a move</strong></summary>

**1. NNUE** · Neural network + Alpha-Beta · 97.2%

The alpha-beta search with a 768→2×256→1 (SCReLU) NNUE in place of the classical evaluation.

**2. Evolved** · Genetic algorithm + Alpha-Beta · 80.7%

Alpha-Beta's search with a 45-weight evaluation nobody tuned: evolution found it, starting from random weights.

**3. Alpha-Beta** · Modern search · 78.5%

PVS negamax, iterative deepening, aspiration windows, quiescence, transposition table, null move, LMR, futility pruning, killers and history.

**4. Mate Hunter** · Proof-Number Search · 75.6%

Best-first search over an AND-OR tree that *proves* forced mates (Allis, 1994); when it finds none, it plays with Alpha-Beta.

**5. AlphaZero-lite** · Neural network + MCTS · 49.3%

PUCT MCTS guided by a policy and value ResNet (6 blocks × 64 filters) instead of random simulations. It evaluates hundreds of positions per second instead of millions.

**6. MCTS** · Monte Carlo Tree Search · 46.7%

UCT with hundreds of thousands of short semi-random simulations; an asymmetric tree.

**7. Minimax** · Exhaustive search · 35.7%

Plain minimax with no pruning at a fixed depth: the tree grows as b^d and suffers from the horizon effect.

**8. Intuition** · Neural network, no search · 23%

Plays the favourite move of AlphaZero-lite's ResNet policy after a single evaluation. It separates what the network knows from what the search adds.

**9. Greedy** · One-ply heuristic · 12.4%

Mates if it can, otherwise captures the most valuable piece, without looking at the reply.

**10. Random** · Chance · 0.9%

Picks any legal move.

</details>

<details>
<summary><strong>Head-to-head results and the NNUE-XL experiment</strong></summary>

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

</details>

## Quick start

Requirements: CMake ≥ 3.20, a C++20 compiler (clang, GCC or MSVC), [Emscripten](https://emscripten.org)
for the web, Node.js and, for training, Python with PyTorch.

Run these commands from the repository root in Bash with Ninja and the Emscripten SDK active.

### 1. Compile WebAssembly

```bash
emcmake cmake -S . -B \
  build-wasm -G Ninja \
  -DCMAKE_BUILD_TYPE=Release
cmake --build build-wasm
```

### 2. Start the web app

```bash
cd web
npm ci
npm run dev
```

Open the local URL printed by Vite.

<details>
<summary><strong>Native build and C++ tests</strong></summary>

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
<summary><strong>Command-line examples</strong></summary>

Use `chess_cli` from the native build and replace the example FEN with a complete position.

119,060,324 nodes

```bash
chess_cli perft 6
```

Analysis with any engine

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

Classical, NNUE and evolved evaluation

```bash
chess_cli eval \
  "r3k2r/p1ppqpb1/..."
```

FEN of Chess960 position no. 518

```bash
chess_cli chess960 518
```

Elo ladder → web/src/data/results.json

```bash
chess_cli tournament \
  --games 30 --movetime \
  1000
```

Best and second-best move, as JSON

```bash
chess_cli analyze \
  --movetime 1000 --fen \
  "..."
```

Facts of a move: hanging pieces, forks, sacrifices…

```bash
chess_cli facts e2e4 --fen \
  "..."
```

Review accuracy → Elo line, web/src/data/accuracy-elo.json

```bash
chess_cli calibrate \
  --games 16 --movetime \
  100
```

Mine puzzles → web/src/data/puzzles.json

```bash
chess_cli puzzles --count \
  300
```

The performance estimate in the review comes from `chess_cli calibrate`: every engine plays itself, NNUE
reviews the games with the web's formulas, and a line is fitted from accuracy in contested positions
(20–80 % to win) to tournament Elo (r = 0.93). It is a rating relative to this lab, not a FIDE one.

</details>

## Architecture

**TypeScript UI** → **Web Worker** → **C++ engines**

The board checks moves locally while a separate worker searches for the best reply. Python trains the networks. The browser only needs the resulting weights.

<details>
<summary><strong>How the two WebAssembly modules work</strong></summary>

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

</details>

<details>
<summary><strong>Source directories</strong></summary>

- [`core/`](core/) · rules: bitboards, attacks (magic bitboards), position, legal generator, game end
- [`engines/`](engines/) · the ten engines, classical and evolved evaluation, transposition table, explainers
- [`nn/`](nn/) · NNUE and ResNet inference
- [`bindings/`](bindings/) · embind interface for WebAssembly
- [`cli/`](cli/) · chess_cli: perft, search, match, eval, datagen, evolve, tournament, chess960, analyze, facts, calibrate, puzzles
- [`tests/`](tests/) · core and engine tests (C++)
- [`training/`](training/) · PyTorch training scripts
- [`nets/`](nets/) · trained networks (embedded in the binary at build time)
- [`web/`](web/) · TypeScript + Vite interface; web/tests holds the unit and end-to-end tests

</details>

## Training

NNUE learns to evaluate positions. AlphaZero-lite predicts moves and their value. Evolved tunes 45 weights by playing successive generations against one another.

<details>
<summary><strong>Self-play, network design and training commands</strong></summary>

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

## Tests

From `web/`, after compiling WebAssembly and installing dependencies. Local browser tests use Google Chrome.

```bash
npm test
npm run build
npm run test:e2e
```

<details>
<summary><strong>Test coverage and continuous integration</strong></summary>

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

Run `npm run screenshots` against the preview server to update both galleries.

</details>

## Credits

"cburnett" pieces by Colin M. L. Burnett (GPLv2+ / CC BY-SA 3.0), via lichess. Opening names from
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0), turned into a
position table by `npm run openings`.

## License

<a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL%20v3-16837c" alt="AGPL v3"></a>

Copyright (c) 2026 Daniel Robles Ruiz

KnightMind is licensed under the [GNU Affero General Public License, version 3 only](LICENSE)
(`AGPL-3.0-only`). Third-party assets retain their own licenses (see Credits).

<p align="center"><a href="#knightmind">↑ Back to top</a></p>
