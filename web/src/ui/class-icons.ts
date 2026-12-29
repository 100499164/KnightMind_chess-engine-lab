// Iconos de las clases de jugada del análisis: un círculo del color de la clase con su signo. El color
// nunca va solo: el icono lleva el signo de ajedrez (!!, ?, ??…) o una forma, y la interfaz pone el nombre.
import type { MoveClass } from '../game/review';

const INK = 'class="cls-ink"';

// Signos de texto centrados en el disco (el centro óptico de estas fuentes queda un pelín por encima)
const glyph = (text: string, size: number) =>
  `<text ${INK} x="10" y="10.4" font-size="${size}" dominant-baseline="central">${text}</text>`;

const GLYPH: Record<MoveClass, string> = {
  brilliant: glyph('!!', 9.6),
  great: glyph('!', 11.5),
  best: `<path ${INK} d="M10 3.8l1.85 3.85 4.2.55-3.07 2.92.78 4.17L10 13.25l-3.76 2.04.78-4.17L3.95 8.2l4.2-.55z" />`,
  excellent: `<path class="cls-stroke" stroke-width="2.4" d="M5.6 10.4l2.9 2.9 5.9-6.6" />`,
  good: `<path class="cls-stroke" stroke-width="1.7" d="M6.4 10.3l2.4 2.4 4.8-5.3" />`,
  book: `<path ${INK} d="M4 6.6c2-.9 4-.8 5.6.5v7.6c-1.6-1.1-3.6-1.2-5.6-.4zM16 6.6c-2-.9-4-.8-5.6.5v7.6c1.6-1.1 3.6-1.2 5.6-.4z" />`,
  forced: `<path class="cls-stroke" stroke-width="2" d="M5 10h8.5M10.3 6.6L13.7 10l-3.4 3.4" />`,
  inaccuracy: glyph('?!', 9),
  mistake: glyph('?', 11.5),
  miss: `<path class="cls-stroke" stroke-width="2.2" d="M6.6 6.6l6.8 6.8M13.4 6.6l-6.8 6.8" />`,
  blunder: glyph('??', 9),
};

/** SVG del icono de una clase (decorativo: el nombre de la clase debe ir al lado o en `label`). */
export function classIcon(cls: MoveClass, label?: string, extra = ''): string {
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="cls-icon cls-${cls}${extra ? ` ${extra}` : ''}" viewBox="0 0 20 20" ${a11y}>
    <circle class="cls-disc" cx="10" cy="10" r="9.5" />${GLYPH[cls]}</svg>`;
}
