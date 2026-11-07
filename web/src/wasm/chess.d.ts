// Tipos del módulo generado por Emscripten (bindings/wasm_api.cpp)

export interface WasmGame {
  load(fen: string): boolean;
  fen(): string;
  startFen(): string;
  turn(): number;
  inCheck(): boolean;
  moveCount(): number;
  movesUci(): string;
  legalMoves(): string;
  play(uci: string): string;
  undo(): boolean;
  status(): string;
  kingSquare(): number;
  sanLine(ucis: string): string;
  delete(): void;
}

export interface WasmSearcher {
  newGame(): void;
  search(
    startFen: string,
    moves: string,
    engineId: string,
    movetimeMs: number,
    depth: number,
    onInfo: (json: string) => void,
  ): string;
  delete(): void;
}

export interface ChessModule {
  Game: new () => WasmGame;
  Searcher: new () => WasmSearcher;
  enginesJson(): string;
}

declare const createChessModule: () => Promise<ChessModule>;
export default createChessModule;
