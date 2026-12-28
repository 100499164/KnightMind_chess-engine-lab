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

// De más débil a más fuerte según el torneo; los que no lo jugaron, al final en su orden
const rank = (id: string) => {
  const e = eloOf(id);
  return e < 0 ? Number.MAX_SAFE_INTEGER : e;
};
ENGINE_CONTENT.sort((a, b) => rank(a.id) - rank(b.id));

export function contentFor(id: string): EngineContent | undefined {
  return ENGINE_CONTENT.find((e) => e.id === id);
}
