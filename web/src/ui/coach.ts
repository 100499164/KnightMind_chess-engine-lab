// KnightMind como acompañante de la partida: reacciona con una expresión y una frase corta a lo que
// pasa en el tablero (el motor piensa, un jaque, una jugada que regala ventaja, una pista, el final).
import { t } from '../i18n';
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
    if (mode === 'eve') this.say('focus', t.coach.eveStart(opts.white ?? '', opts.black ?? ''));
    else if (opts.training) this.say('idea', t.coach.training);
    else this.say('happy', pick(t.coach.greet(this.rival, this.human === 'white')));
  }

  thinking(engine: string) {
    if (this.mode === 'eve' || performance.now() < this.holdUntil) return;
    this.say('think', pick(t.coach.thinking(engine)));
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
      if (san.includes('+')) this.say('wow', t.coach.check(engine, san));
      else if (before !== null && cp !== null && Math.abs(cp - before) > SWING_CP) this.say('wow', t.coach.swing(san));
      else if (san.includes('x')) this.say('focus', t.coach.captures(engine, san));
      else this.say('idle', t.coach.plays(engine, san));
      return;
    }

    if (mate !== null && cp !== null && cp < 0) this.say('sad', t.coach.mateAgainst(engine, Math.abs(mate)));
    else if (mate !== null && cp !== null && cp > 0) this.say('happy', t.coach.mateFor(Math.abs(mate)));
    else if (before !== null && cp !== null && before - cp > SWING_CP) this.say('wow', pick(t.coach.blunder));
    else if (before !== null && cp !== null && cp - before > SWING_CP) this.say('happy', pick(t.coach.good));
    else if (san.includes('+')) this.say('wow', t.coach.check(engine, san));
    else if (cp !== null && cp < -400) this.say('smug', t.coach.losing(engine, san));
    else if (cp !== null && cp > 400) this.say('happy', t.coach.winning(engine, san));
    else if (san.includes('x')) this.say('focus', t.coach.capturesYourTurn(engine, san));
    else this.say('idle', t.coach.playsYourTurn(engine, san));
  }

  hint(san: string | null) {
    this.say('idea', t.coach.hint(san));
  }

  undo() {
    this.lastCp = null;
    this.say('think', pick(t.coach.undo));
  }

  paused(on: boolean) {
    this.say(on ? 'idle' : 'focus', on ? t.coach.paused : t.coach.resumed);
  }

  /** Motor contra motor detenido a mano: sin ganador. */
  stopped() {
    this.say('idle', t.coach.stopped);
  }

  /** Final de la partida. `outcome` es desde el humano; en motor contra motor, el ganador o tablas. */
  gameOver(outcome: 'win' | 'loss' | 'draw', reason: string, winner?: string) {
    if (this.mode === 'eve') {
      this.say(outcome === 'draw' ? 'smug' : 'happy', outcome === 'draw' ? t.coach.eveDraw(reason) : t.coach.eveWin(winner ?? '', reason));
      return;
    }
    if (outcome === 'win') this.say('happy', pick(t.coach.win(reason, this.rival)));
    else if (outcome === 'loss') this.say('sad', pick(t.coach.loss(reason, this.rival)));
    else this.say('smug', t.coach.draw(reason));
  }

  moodFor(outcome: 'win' | 'loss' | 'draw'): Mood {
    return outcome === 'win' ? 'happy' : outcome === 'loss' ? 'sad' : 'smug';
  }
}
