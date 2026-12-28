// Idiomas de la interfaz. El idioma se decide una vez al cargar la página (preferencia guardada o idioma
// del navegador) y no cambia mientras la página está abierta: cambiarlo guarda la preferencia y recarga.
// Así cada módulo puede leer sus textos de `t` directamente, también en constantes de nivel de módulo.
import { en } from './en';
import { es, type Dict } from './es';

export type Lang = 'es' | 'en';
export type { Dict };

const KEY = 'lang';
export const LANGS: Lang[] = ['en', 'es'];

/** Idioma preferido: el guardado, si no el primero del navegador que conozcamos, y si no inglés. */
export function detectLang(stored: string | null, preferred: readonly string[]): Lang {
  if (stored === 'es' || stored === 'en') return stored;
  for (const l of preferred) {
    const base = l.toLowerCase().split('-')[0];
    if (base === 'es' || base === 'en') return base;
  }
  return 'en';
}

function readStored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const lang: Lang = detectLang(
  readStored(),
  typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]),
);

const DICTS: Record<Lang, Dict> = { es, en };

/** Textos de la interfaz en el idioma activo. */
export const t: Dict = DICTS[lang];

/** Etiqueta BCP 47 para Intl, la síntesis de voz y similares. */
export const locale = lang === 'es' ? 'es-ES' : 'en-US';

/** Guarda el idioma y recarga para que toda la interfaz se vuelva a construir con él. */
export function switchLang(next: Lang) {
  if (next === lang) return;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* sin almacenamiento el cambio dura solo esta recarga */
  }
  location.reload();
}

/** Número con los separadores del idioma: 25,5 en español, 25.5 en inglés. */
export function fmt(n: number, decimals = 0): string {
  return n.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Busca un texto por ruta ("nav.home") para los atributos data-i18n del HTML estático. */
export function lookup(path: string, dict: Dict = t): string | undefined {
  let cur: unknown = dict;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

/**
 * Traduce el HTML estático: `data-i18n="ruta"` pone el texto del elemento y
 * `data-i18n-attr="title:ruta;aria-label:ruta"` sus atributos.
 */
export function translateStatic(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const text = lookup(el.dataset.i18n!);
    if (text !== undefined) el.innerHTML = text;
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((el) => {
    for (const pair of el.dataset.i18nAttr!.split(';')) {
      const [attr, path] = pair.split(':').map((s) => s.trim());
      const text = lookup(path);
      if (attr && text !== undefined) el.setAttribute(attr, text);
    }
  });
}
