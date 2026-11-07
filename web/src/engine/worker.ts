// Web Worker que ejecuta los motores C++ (la búsqueda bloquea, así la interfaz sigue fluida).
import createChessModule, { type WasmSearcher } from '../wasm/chess.js';

export type WorkerRequest =
  | { type: 'search'; id: number; startFen: string; moves: string; engine: string; movetimeMs: number; depth: number }
  | { type: 'newGame' };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'info'; id: number; info: string }
  | { type: 'result'; id: number; result: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let searcher: WasmSearcher | null = null;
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
  const result = searcher.search(msg.startFen, msg.moves, msg.engine, msg.movetimeMs, msg.depth, (info) =>
    ctx.postMessage({ type: 'info', id: msg.id, info } satisfies WorkerResponse),
  );
  ctx.postMessage({ type: 'result', id: msg.id, result } satisfies WorkerResponse);
}

ctx.onmessage = (e: MessageEvent<WorkerRequest>) => handle(e.data);

createChessModule().then((module) => {
  searcher = new module.Searcher();
  ctx.postMessage({ type: 'ready' } satisfies WorkerResponse);
  for (const msg of pending.splice(0)) handle(msg);
});
