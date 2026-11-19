// Opciones de partida: ayudas visuales, deshacer, pistas y reloj. Se recuerdan entre visitas.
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

export const AID_LABELS: Record<keyof Aids, string> = {
  evalBar: 'Barra de evaluación',
  arrows: 'Flechas del motor',
  analysis: 'Panel de análisis',
  graph: 'Gráfica de la partida',
  legalDots: 'Marcar jugadas legales',
  lastMove: 'Resaltar la última jugada',
  coords: 'Coordenadas del tablero',
};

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

export const CLOCK_PRESETS: ClockPreset[] = [
  { id: 'none', label: 'Sin reloj', detail: 'Tiempo fijo por jugada', clock: null },
  { id: 'bullet', label: 'Bala', detail: '1 + 0', clock: { baseMs: 60_000, incMs: 0 } },
  { id: 'blitz', label: 'Blitz', detail: '3 + 2', clock: { baseMs: 180_000, incMs: 2_000 } },
  { id: 'rapid', label: 'Rápida', detail: '10 + 5', clock: { baseMs: 600_000, incMs: 5_000 } },
  { id: 'classical', label: 'Clásica', detail: '30 + 20', clock: { baseMs: 1_800_000, incMs: 20_000 } },
  { id: 'custom', label: 'Personalizado', detail: 'Minutos + incremento', clock: { baseMs: 300_000, incMs: 3_000 } },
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
  blind: { notation: 'es', voice: true, autocomplete: true },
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
