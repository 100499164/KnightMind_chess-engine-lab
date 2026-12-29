// Dibujo del árbol de búsqueda que comparten Minimax y Alfa-Beta.
import { t } from '../../i18n';
import type { TreeData, TreeNode } from '../types';
import { focusScroll, layoutTree, pawns } from '../viz';

export interface NodeLook {
  /** Oculto del todo (aún no se ha llegado a ese nivel). */
  hidden?: boolean;
  classes?: string[];
  /** Valor que se escribe bajo el nodo, si ya se conoce. */
  value?: string | null;
}

/** Variante principal: de la raíz hacia abajo por los hijos marcados como mejores. */
export function principal(tree: TreeData): number[] {
  const line = [0];
  for (;;) {
    const cur = line.at(-1)!;
    const next = tree.nodes.find((n) => n.parent === cur && n.best);
    if (!next) return line;
    line.push(next.id);
  }
}

/** Jugadas desde la raíz hasta un nodo, en SAN. */
export function lineTo(tree: TreeData, id: number): string[] {
  const out: string[] = [];
  for (let c = id; c > 0; c = tree.nodes[c].parent) out.unshift(tree.nodes[c].san);
  return out;
}

/** Hijo de la raíz por el que pasa un nodo. */
export function rootChild(tree: TreeData, id: number): TreeNode | null {
  let c = id;
  while (c > 0 && tree.nodes[c].parent !== 0) c = tree.nodes[c].parent;
  return c > 0 ? tree.nodes[c] : null;
}

/** Paso en que se conoce el valor de cada nodo: el último paso de su subárbol. */
export function doneAt(tree: TreeData): number[] {
  const out = tree.nodes.map((n) => n.visit);
  for (let i = tree.nodes.length - 1; i > 0; i--) {
    const p = tree.nodes[i].parent;
    out[p] = Math.max(out[p], out[i]);
  }
  return out;
}

export function renderTree(stage: HTMLElement, tree: TreeData, look: (n: TreeNode) => NodeLook, focus: number, extra = '') {
  const L = layoutTree(tree.nodes);
  let edges = '';
  let dots = '';
  for (const n of tree.nodes) {
    const l = look(n);
    if (l.hidden) continue;
    const cls = [...(l.classes ?? []), n.depth % 2 === 0 ? 'max' : 'min'].join(' ');
    if (n.parent >= 0) {
      edges += `<line class="xp-edge ${cls}" x1="${L.x(n.parent)}" y1="${L.y(n.parent)}" x2="${L.x(n.id)}" y2="${L.y(n.id)}" />`;
      edges += `<text class="xp-san ${cls}" x="${L.x(n.id)}" y="${L.y(n.id) - 15}">${n.san}</text>`;
    }
    const r = n.id === 0 ? 11 : 8.5;
    dots +=
      n.depth % 2 === 0
        ? `<rect class="xp-node ${cls}" x="${L.x(n.id) - r}" y="${L.y(n.id) - r}" width="${2 * r}" height="${2 * r}" rx="3" />`
        : `<circle class="xp-node ${cls}" cx="${L.x(n.id)}" cy="${L.y(n.id)}" r="${r}" />`;
    if (cls.includes('pruned') && !cls.includes('unseen')) dots += `<text class="xp-cut" x="${L.x(n.id)}" y="${L.y(n.id) + 4}">✂</text>`;
    else if (l.value) dots += `<text class="xp-val ${cls}" x="${L.x(n.id)}" y="${L.y(n.id) + 24}">${l.value}</text>`;
  }
  stage.innerHTML = `<div class="xp-tree-scroll"><svg class="xp-tree" viewBox="0 0 ${L.width} ${L.height}" style="min-width:${Math.min(L.width, 640)}px"
      role="img" aria-label="${t.explain.tree}"><g>${edges}</g><g>${dots}</g></svg></div>
    <p class="xv-legend">${t.explain.treeLegend('<span class="lg-max"></span>', '<span class="lg-min"></span>')}</p>${extra}`;
  const scroller = stage.querySelector<HTMLElement>('.xp-tree-scroll')!;
  requestAnimationFrame(() => focusScroll(scroller, L.x(Math.max(0, focus)), L.width, false));
}

export const nodeValue = (n: TreeNode) => pawns(n.value);
