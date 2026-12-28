// Modo a ciegas: sin tablero ni historial. Se anuncia la última jugada (texto y, si se quiere, voz)
// y el jugador escribe la suya en notación algebraica.
import { lang, locale, t } from '../i18n';
import type { Color, LegalMove } from '../engine/types';
import { localSan, matchMove, speakMove, suggestions } from '../game/notation';
import type { BlindSettings } from '../game/settings';

export interface BlindState {
  last: { san: string; mover: Color; who: string; human: boolean } | null;
  moveNumber: number;
  humanToMove: boolean;
  thinking: string | null;   // nombre del motor que está pensando
  legal: LegalMove[];
  intro: string | null;      // descripción de una posición inicial no estándar
  hintsLeft: number;         // -1 = ilimitadas
}

export interface BlindHandlers {
  onMove(uci: string): void;
  /** Consulta de casilla: devuelve el texto o null si no quedan pistas. */
  onQuery(square: string): string | null;
}

const COLOR_TEXT: Record<Color, string> = { white: t.common.whiteLower, black: t.common.blackLower };

/** Lee un texto en voz alta con una voz del idioma de la interfaz, si la hay. */
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = locale;
  const voice = synth.getVoices().find((v) => v.lang.startsWith(lang));
  if (voice) u.voice = voice;
  u.rate = 0.95;
  synth.speak(u);
}

export class BlindView {
  private state: BlindState | null = null;
  private illegal = 0;
  private readonly input: HTMLInputElement;

  constructor(
    private readonly root: HTMLElement,
    private readonly opts: BlindSettings,
    private readonly handlers: BlindHandlers,
  ) {
    root.innerHTML = `
      <div class="blind-intro" id="blind-intro" hidden></div>
      <div class="blind-last">
        <span class="eyebrow" id="blind-who">${t.blind.title}</span>
        <div class="blind-san display" id="blind-san" aria-live="polite">—</div>
        <p class="blind-spoken" id="blind-spoken">${t.blind.idle}</p>
        <button type="button" class="btn small" id="blind-repeat" title="${t.blind.repeatTitle}">${t.blind.repeat}</button>
      </div>
      <form class="blind-form" id="blind-form" autocomplete="off">
        <label for="blind-input" class="blind-label" id="blind-label">${t.blind.yourMove}</label>
        <div class="blind-input-row">
          <input id="blind-input" class="blind-input num" spellcheck="false" autocapitalize="off"
            placeholder="${opts.notation === 'es' ? t.blind.placeholderEs : t.blind.placeholderEn}" />
          <button type="submit" class="btn primary">${t.blind.play}</button>
        </div>
        <div class="blind-suggest" id="blind-suggest"></div>
        <p class="blind-feedback" id="blind-feedback" role="status"></p>
      </form>
      <form class="blind-query" id="blind-query" autocomplete="off">
        <label for="blind-square">${t.blind.query}</label>
        <input id="blind-square" class="num" maxlength="2" placeholder="e4" spellcheck="false" />
        <button type="submit" class="btn small">${t.blind.ask}</button>
        <span class="blind-query-cost" id="blind-query-cost"></span>
        <p class="blind-query-answer" id="blind-query-answer"></p>
      </form>`;
    this.input = this.$<HTMLInputElement>('#blind-input');
    this.bind();
  }

  get illegalAttempts() {
    return this.illegal;
  }

  reset() {
    this.illegal = 0;
    this.input.value = '';
    this.$('#blind-feedback').textContent = '';
    this.$('#blind-query-answer').textContent = '';
    this.$('#blind-suggest').innerHTML = '';
  }

  private $<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.root.querySelector<T>(sel)!;
  }

  update(state: BlindState) {
    this.state = state;
    const { last } = state;

    const intro = this.$('#blind-intro');
    intro.hidden = !state.intro || !!last;
    intro.textContent = state.intro ?? '';

    if (last) {
      const num = `${state.moveNumber}${last.mover === 'white' ? '.' : '…'}`;
      this.$('#blind-who').textContent = `${num} ${last.human ? t.blind.yourMove : `${last.who} · ${COLOR_TEXT[last.mover]}`}`;
      this.$('#blind-san').textContent = localSan(last.san, this.opts.notation);
      this.$('#blind-spoken').textContent = speakMove(last.san);
    } else {
      this.$('#blind-who').textContent = t.blind.title;
      this.$('#blind-san').textContent = '—';
      this.$('#blind-spoken').textContent = t.blind.idle;
    }
    this.$<HTMLButtonElement>('#blind-repeat').disabled = !last;

    const form = this.$('#blind-form');
    form.classList.toggle('waiting', !state.humanToMove);
    this.input.disabled = !state.humanToMove;
    this.$('#blind-label').textContent = state.humanToMove
      ? t.blind.yourMove
      : state.thinking
        ? t.blind.thinking(state.thinking)
        : t.blind.waiting;
    if (state.humanToMove && document.activeElement !== this.$('#blind-square')) this.input.focus();
    if (!state.humanToMove) this.$('#blind-suggest').innerHTML = '';

    const cost = this.$('#blind-query-cost');
    const query = this.$<HTMLButtonElement>('#blind-query button');
    query.disabled = state.hintsLeft === 0;
    cost.textContent = state.hintsLeft < 0 ? t.blind.unlimited : t.blind.costsHint(state.hintsLeft);
  }

  /** Lee en voz alta una jugada del rival, si la voz está activada. */
  announce(san: string) {
    if (this.opts.voice) speak(speakMove(san));
  }

  /** Muestra un texto de ayuda bajo la entrada (por ejemplo, la pista del motor). */
  note(text: string) {
    this.$('#blind-feedback').textContent = text;
    this.$('#blind-feedback').className = 'blind-feedback info';
  }

  private repeat() {
    const last = this.state?.last;
    if (last) speak(speakMove(last.san));
  }

  private submit() {
    const st = this.state;
    if (!st || !st.humanToMove) return;
    const fb = this.$('#blind-feedback');
    const r = matchMove(this.input.value, st.legal, this.opts.notation);
    if (r.kind === 'empty') return;
    if (r.kind === 'move') {
      fb.textContent = '';
      this.input.value = '';
      this.$('#blind-suggest').innerHTML = '';
      this.handlers.onMove(r.move.uci);
      return;
    }
    if (r.kind === 'ambiguous') {
      const opts = r.options.map((m) => localSan(m.san, this.opts.notation));
      fb.textContent = t.blind.ambiguous(opts);
    } else {
      this.illegal++;
      fb.textContent = t.blind.illegal(this.input.value.trim());
    }
    fb.className = 'blind-feedback error';
    this.input.select();
  }

  private renderSuggestions() {
    const st = this.state;
    const box = this.$('#blind-suggest');
    if (!st || !this.opts.autocomplete || !st.humanToMove) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = suggestions(this.input.value, st.legal, this.opts.notation)
      .map((s) => `<button type="button" class="chip num" data-san="${s}">${s}</button>`)
      .join('');
  }

  private bind() {
    this.$('#blind-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
    this.input.addEventListener('input', () => this.renderSuggestions());
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' && !this.input.value) {
        e.preventDefault();
        this.repeat();
      }
    });
    this.$('#blind-suggest').addEventListener('click', (e) => {
      const san = (e.target as HTMLElement).dataset.san;
      if (!san) return;
      this.input.value = san;
      this.submit();
    });
    this.$('#blind-repeat').addEventListener('click', () => this.repeat());
    this.$('#blind-query').addEventListener('submit', (e) => {
      e.preventDefault();
      const field = this.$<HTMLInputElement>('#blind-square');
      const sq = field.value.trim().toLowerCase();
      const answer = this.$('#blind-query-answer');
      if (!/^[a-h][1-8]$/.test(sq)) {
        answer.textContent = t.blind.squarePrompt;
        return;
      }
      const res = this.handlers.onQuery(sq);
      answer.textContent = res ?? t.blind.noHints;
      field.value = '';
      this.input.focus();
    });
  }
}
