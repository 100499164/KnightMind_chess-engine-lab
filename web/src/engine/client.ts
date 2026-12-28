// Cliente del worker de motores. Una búsqueda en curso no se puede interrumpir desde fuera
// (WASM de un solo hilo), así que cancelar = terminar el worker y crear otro nuevo.
import type { MoveFacts, PositionAnalysis, SearchInfo, SearchResult } from './types';
import type { WorkerRequest, WorkerResponse } from './worker';

export interface SearchRequest {
  startFen: string;
  moves: string[];
  engine: string;
  movetimeMs: number;
  depth?: number;
  onInfo?: (info: SearchInfo) => void;
}

interface Pending {
  resolve: (r: never) => void;
  reject: (e: Error) => void;
  onInfo?: (info: SearchInfo) => void;
}

export class CancelledError extends Error {
  constructor() {
    super('search cancelled');
  }
}

export class EngineClient {
  private worker!: Worker;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  constructor() {
    this.spawn();
  }

  private spawn() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if (msg.type === 'ready') return;
      const p = this.pending.get(msg.id);
      if (!p) return;
      if (msg.type === 'info') {
        p.onInfo?.(JSON.parse(msg.info));
      } else {
        this.pending.delete(msg.id);
        const parsed = JSON.parse(msg.result);
        if (parsed.error) p.reject(new Error(parsed.error));
        else p.resolve(parsed as never);
      }
    };
  }

  get busy(): boolean {
    return this.pending.size > 0;
  }

  search(req: SearchRequest): Promise<SearchResult> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (r: never) => void, reject, onInfo: req.onInfo });
      this.post({
        type: 'search',
        id,
        startFen: req.startFen,
        moves: req.moves.join(' '),
        engine: req.engine,
        movetimeMs: req.movetimeMs,
        depth: req.depth ?? 0,
      });
    });
  }

  /** Ejecuta uno de los explicadores didácticos del núcleo C++ (ver engines/explain.h). */
  explain<T>(kind: string, fen: string, a = 0, b = 0): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (r: never) => void, reject });
      this.post({ type: 'explain', id, kind, fen, a, b });
    });
  }

  /** Mejor y segunda mejor jugada de la posición tras `moves`, repartiendo el tiempo entre las dos búsquedas. */
  analyze(startFen: string, moves: string[], firstMs: number, secondMs: number): Promise<PositionAnalysis> {
    return this.request((id) => ({ type: 'analyze', id, startFen, moves: moves.join(' '), firstMs, secondMs }));
  }

  /** Hechos de jugar `played` tras `moves` (qué captura, qué deja colgando, horquillas, sacrificios…). */
  facts(startFen: string, moves: string[], played: string, bestPv: string[], replyPv: string[]): Promise<MoveFacts> {
    return this.request((id) => ({
      type: 'facts',
      id,
      startFen,
      moves: moves.join(' '),
      played,
      bestPv: bestPv.join(' '),
      replyPv: replyPv.join(' '),
    }));
  }

  private request<T>(build: (id: number) => WorkerRequest): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (r: never) => void, reject });
      this.post(build(id));
    });
  }

  newGame() {
    this.post({ type: 'newGame' });
  }

  /** Aborta cualquier búsqueda en curso. */
  cancel() {
    if (!this.busy) return;
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new CancelledError());
    this.pending.clear();
    this.spawn();
  }

  /** Termina el worker para liberar CPU y memoria (el cliente no se puede reutilizar). */
  dispose() {
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new CancelledError());
    this.pending.clear();
  }

  private post(msg: WorkerRequest) {
    this.worker.postMessage(msg);
  }
}
