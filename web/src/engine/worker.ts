// Web Worker que ejecuta los motores C++ (la búsqueda bloquea, así la interfaz sigue fluida).
import createChessModule, { type ChessModule, type WasmSearcher } from '../wasm/chess.js';

export type WorkerRequest =
  | { type: 'search'; id: number; startFen: string; moves: string; engine: string; movetimeMs: number; depth: number }
  | { type: 'newGame' }
  | { type: 'explain'; id: number; kind: string; fen: string; a: number; b: number }
  | { type: 'analyze'; id: number; startFen: string; moves: string; firstMs: number; secondMs: number }
  | { type: 'facts'; id: number; startFen: string; moves: string; played: string; bestPv: string; replyPv: string };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'info'; id: number; info: string }
  | { type: 'result'; id: number; result: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let searcher: WasmSearcher | null = null;
let wasm: ChessModule | null = null;
const pending: WorkerRequest[] = [];

function handle(msg: WorkerRequest) {
  if (!searcher) {
    pending.push(msg);
    return;
  }
  if (msg.type === 'newGame') {
    searcher.newGame();
    return;
  }
  if (msg.type === 'explain' || msg.type === 'analyze' || msg.type === 'facts') {
    const result =
      msg.type === 'explain'
        ? wasm!.explainJson(msg.kind, msg.fen, msg.a, msg.b)
        : msg.type === 'analyze'
          ? searcher.analyze(msg.startFen, msg.moves, msg.firstMs, msg.secondMs)
          : searcher.facts(msg.startFen, msg.moves, msg.played, msg.bestPv, msg.replyPv);
    ctx.postMessage({ type: 'result', id: msg.id, result } satisfies WorkerResponse);
    return;
  }
  const result = searcher.search(msg.startFen, msg.moves, msg.engine, msg.movetimeMs, msg.depth, (info) =>
    ctx.postMessage({ type: 'info', id: msg.id, info } satisfies WorkerResponse),
  );
  ctx.postMessage({ type: 'result', id: msg.id, result } satisfies WorkerResponse);
}

ctx.onmessage = (e: MessageEvent<WorkerRequest>) => handle(e.data);

createChessModule().then((module) => {
  wasm = module;
  searcher = new module.Searcher();
  ctx.postMessage({ type: 'ready' } satisfies WorkerResponse);
  for (const msg of pending.splice(0)) handle(msg);
});
