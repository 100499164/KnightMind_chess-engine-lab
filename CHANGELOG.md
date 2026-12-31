# Changelog

## 1.0.0 · 2026-12-31

First complete release of KnightMind, a chess engine lab that runs entirely in the browser.

### Engines
- Ten engines written from scratch in C++20 behind one interface, from a random mover to alpha-beta
  with an NNUE network, an AlphaZero-style MCTS, a proof-number mate hunter and an evaluation evolved by
  a genetic algorithm.
- Networks trained with PyTorch and run with hand-written C++ inference; a rules core built on
  bitboards and magic bitboards, verified with perft and supporting Chess960.
- Ranked by a 1,350-game round-robin tournament; everything compiled to WebAssembly and run in a
  Web Worker.

### Playing
- Human vs engine, engine vs engine and blindfold play with voice and algebraic input in English or
  Spanish.
- Clocks with increment, separate visual aids, limited hints, takebacks, FEN and training start
  positions, and Chess960.
- A new game dialog with a showcase of the chosen rival and preview boards.
- Games survive a reload and pause while you are on another page; you can resign or stop an engine
  match, and the PGN records how the game ended.

### Learning
- Game review: every move is classified with a reason, there is an accuracy and performance summary,
  and mistakes can be retried.
- 300 tactical puzzles mined from engine games, each solution checked by NNUE.
- A "Watch it think" walkthrough on every engine page, driven by C++ tracers of each algorithm.

### Site
- An editorial interface in English and Spanish (English unless Spanish is chosen).
- An installable offline app (PWA).
- Tests: CI with native and web builds, unit and end-to-end tests, accessibility checks and a
  Lighthouse audit.
- Deployment to GitHub Pages.
