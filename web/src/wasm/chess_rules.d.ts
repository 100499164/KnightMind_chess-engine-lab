// Tipos del módulo ligero de reglas (bindings/wasm_api.cpp compilado con CHESS_RULES_ONLY):
// lo mismo que el módulo completo salvo los motores.
import type { WasmGame } from './chess.js';

export interface RulesModule {
  Game: new () => WasmGame;
  /** Posición inicial de Chess960 por número de Scharnagl (0..959). */
  chess960Fen(n: number): string;
}

declare const createRulesModule: () => Promise<RulesModule>;
export default createRulesModule;
