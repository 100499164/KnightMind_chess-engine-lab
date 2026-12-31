// Reloj de ajedrez: cuenta atrás por bando con incremento (Fischer). Usa performance.now() para no
// acumular error aunque el temporizador de la página vaya con retraso.
import type { Color } from '../engine/types';
import type { ClockSetting } from './settings';

export class ChessClock {
  private remaining: Record<Color, number>;
  private running: Color | null = null;
  private since = 0;
  private timer: number | null = null;
  private flagged = false;

  constructor(
    readonly setting: ClockSetting,
    private readonly onTick: () => void,
    private readonly onFlag: (color: Color) => void,
  ) {
    this.remaining = { white: setting.baseMs, black: setting.baseMs };
  }

  timeLeft(color: Color): number {
    const elapsed = this.running === color ? performance.now() - this.since : 0;
    return Math.max(0, this.remaining[color] - elapsed);
  }

  /** Pone el tiempo restante de cada bando (al recuperar una partida guardada). */
  setTimes(times: Record<Color, number>) {
    this.pause();
    this.remaining = { white: Math.max(0, times.white), black: Math.max(0, times.black) };
  }

  get active(): Color | null {
    return this.running;
  }

  /** Arranca (o reanuda) la cuenta del bando al turno. */
  start(color: Color) {
    if (this.flagged) return;
    this.pause();
    this.running = color;
    this.since = performance.now();
    this.timer = window.setInterval(() => this.tick(), 100);
  }

  /** Detiene la cuenta conservando el tiempo restante. */
  pause() {
    if (this.running) this.remaining[this.running] = this.timeLeft(this.running);
    this.running = null;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /** El bando `mover` ha jugado: recibe su incremento y empieza a contar el rival. */
  moved(mover: Color) {
    this.pause();
    if (this.flagged) return;
    this.remaining[mover] += this.setting.incMs;
    this.start(mover === 'white' ? 'black' : 'white');
  }

  dispose() {
    this.pause();
    this.flagged = true;
  }

  private tick() {
    const color = this.running;
    if (!color) return;
    if (this.timeLeft(color) <= 0) {
      this.pause();
      this.remaining[color] = 0;
      this.flagged = true;
      this.onTick();
      this.onFlag(color);
      return;
    }
    this.onTick();
  }
}

/** 4:05 · 0:09.4 (décimas por debajo de 10 s) · 1:02:30 */
export function formatClock(ms: number): string {
  if (ms < 10_000) return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`;
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Tiempo para una jugada del motor según su reloj (gestión de tiempo sencilla). */
export function engineBudget(timeLeftMs: number, incMs: number): number {
  const budget = Math.min(timeLeftMs / 30 + incMs * 0.8, timeLeftMs / 4);
  return Math.max(50, Math.floor(budget));
}
