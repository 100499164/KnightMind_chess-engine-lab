// Información de presentación de cada motor (el nombre y la descripción vienen del C++).
export interface EngineMeta {
  family: string;
  defaultMovetimeMs: number;
  usesTime: boolean;       // los motores triviales responden al instante
  accent: string;          // color de acento en la interfaz
}

export const ENGINE_META: Record<string, EngineMeta> = {
  random: { family: 'Azar', defaultMovetimeMs: 0, usesTime: false, accent: '#9aa5b1' },
  greedy: { family: 'Heurística', defaultMovetimeMs: 0, usesTime: false, accent: '#e0a458' },
  minimax: { family: 'Búsqueda', defaultMovetimeMs: 1500, usesTime: true, accent: '#7fb7be' },
  mcts: { family: 'Monte Carlo', defaultMovetimeMs: 1500, usesTime: true, accent: '#c678dd' },
  alphabeta: { family: 'Búsqueda', defaultMovetimeMs: 1000, usesTime: true, accent: '#5b8def' },
  nnue: { family: 'Red neuronal', defaultMovetimeMs: 1000, usesTime: true, accent: '#3fb26a' },
  alphazero: { family: 'Red neuronal + MCTS', defaultMovetimeMs: 2000, usesTime: true, accent: '#e5534b' },
  policy: { family: 'Red neuronal sin búsqueda', defaultMovetimeMs: 0, usesTime: false, accent: '#f28fad' },
  pns: { family: 'Demostración', defaultMovetimeMs: 1000, usesTime: true, accent: '#e9c46a' },
  evolved: { family: 'Algoritmo genético', defaultMovetimeMs: 1000, usesTime: true, accent: '#9ccc65' },
};

export function metaFor(id: string): EngineMeta {
  return ENGINE_META[id] ?? { family: '', defaultMovetimeMs: 1000, usesTime: true, accent: '#888' };
}
