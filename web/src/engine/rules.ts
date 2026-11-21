// Reglas del ajedrez en el hilo principal, delegadas al núcleo C++ (WASM).
import createChessModule, { type ChessModule, type WasmGame } from '../wasm/chess.js';
import type { EngineDescriptor, GameStatus, LegalMove } from './types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let modulePromise: Promise<ChessModule> | null = null;

export function loadModule(): Promise<ChessModule> {
  modulePromise ??= createChessModule();
  return modulePromise;
}

export class Rules {
  private readonly game: WasmGame;
  private readonly module: ChessModule;

  private constructor(module: ChessModule) {
    this.module = module;
    this.game = new module.Game();
  }

  static async create(): Promise<Rules> {
    return new Rules(await loadModule());
  }

  engines(): EngineDescriptor[] {
    return JSON.parse(this.module.enginesJson());
  }

  /** FEN de la posición de Chess960 número `n` (0..959; 518 es la posición normal). */
  chess960Fen(n: number): string {
    return this.module.chess960Fen(n);
  }

  load(fen: string): boolean {
    return this.game.load(fen.trim());
  }

  fen(): string {
    return this.game.fen();
  }

  startFen(): string {
    return this.game.startFen();
  }

  movesUci(): string {
    return this.game.movesUci();
  }

  moveCount(): number {
    return this.game.moveCount();
  }

  legalMoves(): LegalMove[] {
    return JSON.parse(this.game.legalMoves());
  }

  /** Juega una jugada UCI. Devuelve su SAN o null si es ilegal. */
  play(uci: string): string | null {
    const san = this.game.play(uci);
    return san === '' ? null : san;
  }

  undo(): boolean {
    return this.game.undo();
  }

  status(): GameStatus {
    return JSON.parse(this.game.status());
  }

  kingSquare(): number {
    return this.game.kingSquare();
  }

  sanLine(ucis: string[]): string[] {
    return JSON.parse(this.game.sanLine(ucis.join(' ')));
  }
}
