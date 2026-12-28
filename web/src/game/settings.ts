// Opciones de partida: ayudas visuales, deshacer, pistas y reloj. Se recuerdan entre visitas.
import { lang, t } from '../i18n';
import type { Notation } from './notation';

export interface Aids {
  evalBar: boolean;
  arrows: boolean;
  analysis: boolean;
  graph: boolean;
  legalDots: boolean;
  lastMove: boolean;
  coords: boolean;
}

export const AID_LABELS: Record<keyof Aids, string> = t.settings.aids;

export const AID_PRESETS: Record<'training' | 'tournament', Aids> = {
  training: { evalBar: true, arrows: true, analysis: true, graph: true, legalDots: true, lastMove: true, coords: true },
  tournament: { evalBar: false, arrows: false, analysis: false, graph: false, legalDots: false, lastMove: true, coords: true },
};

export interface ClockSetting {
  baseMs: number;
  incMs: number;
}

export interface ClockPreset {
  id: string;
  label: string;
  detail: string;
  clock: ClockSetting | null;
}

const preset = (id: string, clock: ClockSetting | null): ClockPreset => {
  const [label, detail] = t.settings.clocks[id];
  return { id, label, detail, clock };
};

export const CLOCK_PRESETS: ClockPreset[] = [
  preset('none', null),
  preset('bullet', { baseMs: 60_000, incMs: 0 }),
  preset('blitz', { baseMs: 180_000, incMs: 2_000 }),
  preset('rapid', { baseMs: 600_000, incMs: 5_000 }),
  preset('classical', { baseMs: 1_800_000, incMs: 20_000 }),
  preset('custom', { baseMs: 300_000, incMs: 3_000 }),
];

/** Pistas por partida: -1 = ilimitadas. */
export type HintBudget = 0 | 3 | -1;

export interface BlindSettings {
  notation: Notation;
  voice: boolean;        // leer en voz alta las jugadas del motor
  autocomplete: boolean; // sugerir jugadas legales al escribir
}

export interface GameSettings {
  aids: Aids;
  allowUndo: boolean;
  hints: HintBudget;
  clockPreset: string;
  customClock: ClockSetting;
  movetimeMs: number; // tiempo por jugada del motor cuando no hay reloj
  blind: BlindSettings;
}

export const DEFAULT_SETTINGS: GameSettings = {
  aids: { ...AID_PRESETS.training },
  allowUndo: true,
  hints: 3,
  clockPreset: 'none',
  customClock: { baseMs: 300_000, incMs: 3_000 },
  movetimeMs: 1000,
  // La notación a ciegas por defecto es la del idioma de la interfaz
  blind: { notation: lang, voice: true, autocomplete: true },
};

const KEY = 'game-settings-v1';

export function loadSettings(): GameSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...raw,
      aids: { ...DEFAULT_SETTINGS.aids, ...raw.aids },
      customClock: { ...DEFAULT_SETTINGS.customClock, ...raw.customClock },
      blind: { ...DEFAULT_SETTINGS.blind, ...raw.blind },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(s: GameSettings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clockOf(s: GameSettings): ClockSetting | null {
  if (s.clockPreset === 'custom') return s.customClock;
  return CLOCK_PRESETS.find((p) => p.id === s.clockPreset)?.clock ?? null;
}
