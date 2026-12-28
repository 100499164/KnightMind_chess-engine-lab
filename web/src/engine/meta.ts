// Información de presentación de cada motor (el nombre y la descripción vienen del C++).
import { t } from '../i18n';

export interface EngineMeta {
  family: string;
  defaultMovetimeMs: number;
  usesTime: boolean;       // los motores triviales responden al instante
  accent: string;          // color de acento en la interfaz
}

export const ENGINE_META: Record<string, EngineMeta> = {
  random: { family: t.engines.families.random, defaultMovetimeMs: 0, usesTime: false, accent: '#9aa5b1' },
  greedy: { family: t.engines.families.greedy, defaultMovetimeMs: 0, usesTime: false, accent: '#e0a458' },
  minimax: { family: t.engines.families.minimax, defaultMovetimeMs: 1500, usesTime: true, accent: '#7fb7be' },
  mcts: { family: t.engines.families.mcts, defaultMovetimeMs: 1500, usesTime: true, accent: '#c678dd' },
  alphabeta: { family: t.engines.families.alphabeta, defaultMovetimeMs: 1000, usesTime: true, accent: '#5b8def' },
  nnue: { family: t.engines.families.nnue, defaultMovetimeMs: 1000, usesTime: true, accent: '#3fb26a' },
  alphazero: { family: t.engines.families.alphazero, defaultMovetimeMs: 2000, usesTime: true, accent: '#e5534b' },
  policy: { family: t.engines.families.policy, defaultMovetimeMs: 0, usesTime: false, accent: '#f28fad' },
  pns: { family: t.engines.families.pns, defaultMovetimeMs: 1000, usesTime: true, accent: '#e9c46a' },
  evolved: { family: t.engines.families.evolved, defaultMovetimeMs: 1000, usesTime: true, accent: '#9ccc65' },
};

export function metaFor(id: string): EngineMeta {
  return ENGINE_META[id] ?? { family: '', defaultMovetimeMs: 1000, usesTime: true, accent: '#888' };
}
