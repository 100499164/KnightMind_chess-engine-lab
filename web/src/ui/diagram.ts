// Diagramas estáticos al estilo de un libro de ajedrez: un tablero pequeño en SVG con las piezas de la
// web y flechas para las jugadas. Sin interacción; los usa la lista de motores.
import { parsePlacement, pieceUrl } from '../board/board';

export type ArrowKind = 'best' | 'reply' | 'any';

export interface DiagramArrow {
  uci: string;
  kind: ArrowKind;
  /** Grosor relativo (1 por defecto): la intuición de la red lo usa para sus probabilidades. */
  weight?: number;
  /** Número sobre el destino, para las líneas de varias jugadas. */
  label?: string;
}

const sq = (name: string) => ({ x: name.charCodeAt(0) - 97, y: 7 - (Number(name[1]) - 1) });

export function diagramSvg(fen: string, arrows: DiagramArrow[], label: string): string {
  // Un fondo claro y las 32 casillas oscuras en un único path: diez diagramas en una página son mucho DOM
  let dark = '';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if ((r + f) % 2) dark += `M${f} ${r}h1v1h-1z`;
  const squares = `<rect width="8" height="8" class="lt"/><path d="${dark}" class="dk"/>`;
  let pieces = '';
  for (const [index, code] of parsePlacement(fen)) {
    const x = index % 8;
    const y = 7 - Math.floor(index / 8);
    pieces += `<image href="${pieceUrl(code)}" x="${x}" y="${y}" width="1" height="1"/>`;
  }
  const lines = arrows
    .map((a) => {
      const from = sq(a.uci.slice(0, 2));
      const to = sq(a.uci.slice(2, 4));
      const [x1, y1, x2, y2] = [from.x + 0.5, from.y + 0.5, to.x + 0.5, to.y + 0.5];
      // Cuerpo hasta la base de la punta y punta como triángulo: sin <marker>, que repetiría ids en la página
      const len = Math.hypot(x2 - x1, y2 - y1);
      const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
      const w = 0.22 * (a.weight ?? 1);
      const head = Math.max(0.42, w * 2.2);
      const tip = { x: x2 - ux * 0.18, y: y2 - uy * 0.18 };
      const base = { x: tip.x - ux * head, y: tip.y - uy * head };
      const half = head * 0.55;
      const pts = [
        [tip.x, tip.y],
        [base.x - uy * half, base.y + ux * half],
        [base.x + uy * half, base.y - ux * half],
      ]
        .map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`)
        .join(' ');
      // El número de la jugada va en la esquina de la casilla de origen, junto a la pieza que mueve, como en
      // los libros: en mitad de las flechas se amontonaban y tapaban las cortas
      const [tx, ty] = [from.x + 0.21, from.y + 0.21];
      const tag = a.label
        ? `<circle cx="${tx}" cy="${ty}" r="0.2" class="tag"/><text transform="translate(${tx} ${ty + 0.1}) scale(0.01)">${a.label}</text>`
        : '';
      // En una línea de varias jugadas, cada una algo más tenue que la anterior
      const fade = a.label ? ` opacity="${Math.max(0.5, 1 - (Number(a.label) - 1) * 0.2).toFixed(2)}"` : '';
      return `<g class="arrow ${a.kind}"${fade}><line x1="${x1}" y1="${y1}" x2="${base.x.toFixed(3)}" y2="${base.y.toFixed(3)}" stroke-width="${w.toFixed(3)}"/><polygon points="${pts}"/>${tag}</g>`;
    })
    .join('');
  return `<svg class="diagram" viewBox="0 0 8 8" role="img" aria-label="${label}">${squares}${pieces}${lines}</svg>`;
}
