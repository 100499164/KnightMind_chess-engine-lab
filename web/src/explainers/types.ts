// Datos que devuelven los explicadores del núcleo C++ (engines/explain.h) a través del worker.

export interface TreeNode {
  id: number;
  parent: number;
  depth: number;
  san: string;
  alpha: number;
  beta: number;
  value: number;
  visit: number;
  pruned: boolean;
  leaf: boolean;
  best: boolean;
}

export interface TreeData {
  depth: number;
  width: number;
  value: number;
  steps: number;
  minimaxNodes: number;
  alphaBetaNodes: number;
  otherOrderNodes: number;
  nodes: TreeNode[];
}

export interface MctsChild {
  san: string;
  uci: string;
  visits: number;
  q: number;
  ucb: number | null;
  children?: MctsChild[];
}

export interface MctsSnapshot {
  iteration: number;
  nodes: number;
  children: MctsChild[];
  last: { path: string[]; expanded: string; rollout: string[]; result: number };
}

export interface MctsData {
  side: 'white' | 'black';
  snapshots: MctsSnapshot[];
}

export interface NnueData {
  eval: number;
  pieces: { sq: number; delta: number }[];
  white: number[];
  black: number[];
}

export interface PolicyData {
  legal: number;
  moves: { uci: string; san: string; p: number }[];
  value: number;
}

export interface GreedyMove {
  san: string;
  uci: string;
  score: number;
  mate: boolean;
  captured: string | null;
  reply: string | null;
  net: number;
  matedAfter: boolean;
}

export interface GreedyData {
  before: number;
  legal: number;
  ties: number;
  moves: GreedyMove[];
}

export interface EvolvedTerm {
  id: 'material' | 'pst' | 'pawns' | 'rooks' | 'mobility' | 'bishopPair' | 'king' | 'tempo';
  white: number;
  black: number;
  value: number;
}

export interface EvolvedData {
  eval: number;
  phase: number;
  terms: EvolvedTerm[];
  evolved: { piece: string; mg: number; eg: number }[];
  classic: { piece: string; mg: number; eg: number }[];
}

export interface PnsChild {
  san: string;
  pn: number | null;
  dn: number | null;
  expanded: boolean;
  children?: PnsChild[];
}

export interface PnsSnapshot {
  iteration: number;
  nodes: number;
  pn: number | null;
  dn: number | null;
  path: string[];
  children: PnsChild[];
}

export interface PnsData {
  result: 'proven' | 'disproven' | 'unknown';
  iterations: number;
  nodes: number;
  maxDepth: number;
  line: { uci: string; san: string }[];
  snapshots: PnsSnapshot[];
}

export interface PuctChild {
  san: string;
  uci: string;
  prior: number;
  visits: number;
  q: number;
  u: number;
}

export interface PuctSnapshot {
  simulation: number;
  nodes: number;
  path: string[];
  leafValue: number;
  children: PuctChild[];
}

export interface PuctData {
  side: 'white' | 'black';
  value: number;
  legal: number;
  cpuct: number;
  snapshots: PuctSnapshot[];
}
