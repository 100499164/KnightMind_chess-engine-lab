// Contenido editorial de cada motor: lo que se muestra en la página de inicio y en su ficha, en el idioma
// de la interfaz (engines.es.ts, engines.en.ts). Las cifras se han medido con `chess_cli search` y
// `chess_cli tournament` (ver README).
import { lang, type Lang } from '../i18n';
import { ENGINES_EN } from './engines.en';
import { ENGINES_ES } from './engines.es';
import { eloOf } from './results';

export interface EngineFact {
  label: string;
  value: string;
}

export interface EngineContent {
  id: string;
  name: string;
  /** Una frase: la idea del motor. */
  tagline: string;
  /** Párrafos de la ficha. */
  body: string[];
  /** Pseudo-código corto del bucle principal. */
  pseudo: string;
  facts: EngineFact[];
  strong: string;
  weak: string;
}

const CONTENT: Record<Lang, EngineContent[]> = { es: ENGINES_ES, en: ENGINES_EN };
export const ENGINE_CONTENT: EngineContent[] = [...CONTENT[lang]];

// Un único orden en toda la web, el del torneo: de más fuerte a más débil (el n.º 1 es el mismo en la lista,
// en su ficha y al elegir rival). Los que no lo jugaron, al final en su orden
const rank = (id: string) => {
  const e = eloOf(id);
  return e < 0 ? Number.MIN_SAFE_INTEGER : e;
};
ENGINE_CONTENT.sort((a, b) => rank(b.id) - rank(a.id));

/** Motores que jugaron el torneo, en el orden de la web: su posición aquí es su puesto. */
export const RANKED: EngineContent[] = ENGINE_CONTENT.filter((e) => eloOf(e.id) >= 0);

/** Puesto en el torneo (1 = el más fuerte), el mismo en la lista, en la ficha y en su algoritmo; undefined si no lo jugó. */
export function rankOf(id: string): number | undefined {
  const i = RANKED.findIndex((e) => e.id === id);
  return i < 0 ? undefined : i + 1;
}

export function contentFor(id: string): EngineContent | undefined {
  return ENGINE_CONTENT.find((e) => e.id === id);
}
