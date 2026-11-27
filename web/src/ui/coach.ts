// KnightMind como acompañante de la partida: reacciona con una expresión y una frase corta a lo que
// pasa en el tablero (el motor piensa, un jaque, una jugada que regala ventaja, una pista, el final).
import { mascotSvg, setMood, type Mood } from '../brand/mascot';
import type { Color } from '../engine/types';

export type CoachMode = 'hve' | 'eve';

/** Puntos de evaluación (centipeones) desde los que una jugada se considera un error o un acierto. */
const SWING_CP = 180;

const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

export class Coach {
  private readonly svg: SVGSVGElement;
  private readonly text: HTMLElement;
  private mode: CoachMode = 'hve';
  private human: Color = 'white';
  private rival = '';
  /** Última evaluación conocida desde el punto de vista del humano (o de las blancas en motor vs motor). */
  private lastCp: number | null = null;
  /** El saludo inicial no se pisa enseguida con «está pensando». */
  private holdUntil = 0;

  constructor(host: HTMLElement) {
    host.innerHTML = `
      <div class="coach-mascot">${mascotSvg({ mood: 'idle' })}</div>
      <p class="coach-text" aria-live="polite"></p>`;
    this.svg = host.querySelector('.mascot')!;
    this.text = host.querySelector('.coach-text')!;
  }

  private say(mood: Mood, text: string) {
    setMood(this.svg, mood);
    if (this.text.textContent === text) return;
    this.text.textContent = text;
    this.text.classList.remove('pop');
    void this.text.offsetWidth; // reinicia la animación
    this.text.classList.add('pop');
  }

  start(mode: CoachMode, opts: { human?: Color; rival?: string; white?: string; black?: string; training?: boolean }) {
    this.mode = mode;
    this.human = opts.human ?? 'white';
    this.rival = opts.rival ?? '';
    this.lastCp = null;
    this.holdUntil = performance.now() + 2500;
    if (mode === 'eve') this.say('focus', `${opts.white} contra ${opts.black}. Yo comento, tú disfruta.`);
    else if (opts.training) this.say('idea', 'Posición de entrenamiento: lee el objetivo y a por ello.');
    else
      this.say(
        'happy',
        pick([
          `¡Suerte contra ${this.rival}! Juegas con ${this.human === 'white' ? 'blancas' : 'negras'}.`,
          `${this.rival} está listo. ¿Y tú?`,
          `Nueva partida contra ${this.rival}. Piensa antes de mover.`,
        ]),
      );
  }

  thinking(engine: string) {
    if (this.mode === 'eve' || performance.now() < this.holdUntil) return;
    this.say('think', pick([`${engine} está pensando…`, `${engine} calcula variantes…`, `Silencio: ${engine} piensa.`]));
  }

  /**
   * Un motor ha jugado. `cp` es su evaluación vista desde las blancas, si la hay. En humano contra motor
   * se compara con la anterior para saber si la última jugada del humano fue un error o un acierto.
   */
  engineMoved(engine: string, san: string, cpWhite: number | null, mate: number | null) {
    const sign = this.mode === 'eve' || this.human === 'white' ? 1 : -1;
    const cp = mate !== null ? Math.sign(mate) * sign * 10000 : cpWhite === null ? null : cpWhite * sign;
    const before = this.lastCp;
    if (cp !== null) this.lastCp = cp;

    if (this.mode === 'eve') {
      if (san.includes('+')) this.say('wow', `¡Jaque! ${engine} juega ${san}.`);
      else if (before !== null && cp !== null && Math.abs(cp - before) > SWING_CP)
        this.say('wow', `¡Uy! Con ${san} la evaluación da un vuelco.`);
      else if (san.includes('x')) this.say('focus', `${engine} captura: ${san}.`);
      else this.say('idle', `${engine} juega ${san}.`);
      return;
    }

    if (mate !== null && cp !== null && cp < 0) this.say('sad', `${engine} ha visto un mate en ${Math.abs(mate)}. Defiéndete…`);
    else if (mate !== null && cp !== null && cp > 0) this.say('happy', `¡Tienes mate en ${Math.abs(mate)}! Búscalo.`);
    else if (before !== null && cp !== null && before - cp > SWING_CP)
      this.say('wow', pick(['¡Uy! Tu última jugada regala ventaja.', 'Eso le ha gustado mucho al motor…', '¡Cuidado! Algo se te escapó.']));
    else if (before !== null && cp !== null && cp - before > SWING_CP)
      this.say('happy', pick(['¡Buena jugada! El motor no se lo esperaba.', '¡Bien visto!', 'Eso ha dolido al motor.']));
    else if (san.includes('+')) this.say('wow', `¡Jaque! ${engine} juega ${san}.`);
    else if (cp !== null && cp < -400) this.say('smug', `${engine} juega ${san}. La cosa pinta mal…`);
    else if (cp !== null && cp > 400) this.say('happy', `${engine} juega ${san}. ¡Vas ganando!`);
    else if (san.includes('x')) this.say('focus', `${engine} captura: ${san}. Te toca.`);
    else this.say('idle', `${engine} juega ${san}. Te toca.`);
  }

  hint(san: string | null) {
    this.say('idea', san ? `¡Idea! Mira la flecha: ${san}.` : '¡Tengo una idea! Te la apunto.');
  }

  undo() {
    this.lastCp = null;
    this.say('think', pick(['Volvemos atrás. Piénsalo otra vez.', 'Rebobinando…', 'Segunda oportunidad.']));
  }

  paused(on: boolean) {
    this.say(on ? 'idle' : 'focus', on ? 'Partida en pausa.' : 'Seguimos.');
  }

  /** Final de la partida. `outcome` es desde el humano; en motor contra motor, el ganador o tablas. */
  gameOver(outcome: 'win' | 'loss' | 'draw', reason: string, winner?: string) {
    if (this.mode === 'eve') {
      this.say(outcome === 'draw' ? 'smug' : 'happy', outcome === 'draw' ? `Tablas ${reason}.` : `¡Gana ${winner} ${reason}!`);
      return;
    }
    if (outcome === 'win') this.say('happy', pick([`¡Has ganado ${reason}! Enhorabuena.`, `¡Victoria ${reason}! ${this.rival} no lo vio venir.`]));
    else if (outcome === 'loss') this.say('sad', pick([`Has perdido ${reason}. ¿La revancha?`, `${this.rival} gana ${reason}. ¡Otra!`]));
    else this.say('smug', `Tablas ${reason}. Nada mal.`);
  }

  moodFor(outcome: 'win' | 'loss' | 'draw'): Mood {
    return outcome === 'win' ? 'happy' : outcome === 'loss' ? 'sad' : 'smug';
  }
}
