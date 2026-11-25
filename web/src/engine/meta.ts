// Información de presentación de cada motor (el nombre y la descripción vienen del C++).
export interface EngineMeta {
  family: string;
  strength: number;        // 1..7, para la escala visual
  defaultMovetimeMs: number;
  usesTime: boolean;       // los motores triviales responden al instante
  accent: string;          // color de acento en la interfaz
}

export const ENGINE_META: Record<string, EngineMeta> = {
  random: { family: 'Azar', strength: 1, defaultMovetimeMs: 0, usesTime: false, accent: '#9aa5b1' },
  greedy: { family: 'Heurística', strength: 2, defaultMovetimeMs: 0, usesTime: false, accent: '#e0a458' },
  minimax: { family: 'Búsqueda', strength: 3, defaultMovetimeMs: 1500, usesTime: true, accent: '#7fb7be' },
  mcts: { family: 'Monte Carlo', strength: 4, defaultMovetimeMs: 1500, usesTime: true, accent: '#c678dd' },
  alphabeta: { family: 'Búsqueda', strength: 6, defaultMovetimeMs: 1000, usesTime: true, accent: '#5b8def' },
  nnue: { family: 'Red neuronal', strength: 7, defaultMovetimeMs: 1000, usesTime: true, accent: '#3fb26a' },
  alphazero: { family: 'Red neuronal + MCTS', strength: 5, defaultMovetimeMs: 2000, usesTime: true, accent: '#e5534b' },
  policy: { family: 'Red neuronal sin búsqueda', strength: 2, defaultMovetimeMs: 0, usesTime: false, accent: '#f28fad' },
  pns: { family: 'Demostración', strength: 6, defaultMovetimeMs: 1000, usesTime: true, accent: '#e9c46a' },
  evolved: { family: 'Algoritmo genético', strength: 6, defaultMovetimeMs: 1000, usesTime: true, accent: '#9ccc65' },
};

export function metaFor(id: string): EngineMeta {
  return ENGINE_META[id] ?? { family: '', strength: 1, defaultMovetimeMs: 1000, usesTime: true, accent: '#888' };
}
