// Explicaciones en lenguaje natural de cada jugada de una partida revisada: a partir de su clase, de los
// hechos que calcula el núcleo C++ (qué captura, qué deja colgando, horquillas, sacrificios…) y de las
// líneas del motor se escriben una o dos frases, como haría un entrenador.
import { t, type Dict } from '../i18n';
import type { Mood } from '../brand/mascot';
import type { MoveFacts } from '../engine/types';
import { winPercent, type MoveClass, type SideEval } from './review';

type Words = Dict['review']['story'];

export interface StoryLine {
  san: string;
  pvSan: string[];
}

export interface StoryInput {
  cls: MoveClass;
  facts: MoveFacts | null;
  /** Evaluación de la mejor jugada y tras la jugada hecha, desde quien mueve. */
  before: SideEval;
  after: SideEval;
  /** Mejor línea desde la posición anterior a la jugada. */
  best: StoryLine | null;
  /** Segunda mejor jugada y su evaluación, desde quien mueve. */
  second: (StoryLine & { eval: SideEval }) | null;
  /** Mejor respuesta del rival tras la jugada hecha. */
  reply: StoryLine | null;
  /** Nombre de la apertura (para las jugadas de teoría). */
  opening: string | null;
  missedMate: boolean;
}

export interface Story {
  text: string;
  mood: Mood;
}

export const CLASS_MOOD: Record<MoveClass, Mood> = {
  brilliant: 'wow',
  great: 'happy',
  best: 'happy',
  excellent: 'smug',
  good: 'smug',
  book: 'idle',
  forced: 'idle',
  inaccuracy: 'think',
  mistake: 'wow',
  miss: 'think',
  blunder: 'sad',
};

/** Lo primero que destaca de una jugada correcta (mate, horquilla, coronación, captura…). */
function highlight(f: MoveFacts | null, w: Words): string {
  if (!f) return '';
  if (f.mate) return w.mate;
  if (f.fork.length >= 2) return w.fork(w.piece(f.piece), f.fork.map((x) => w.piece(x.piece)));
  if (f.promotion) return w.promotes(w.piece(f.promotion));
  if (f.capture && !f.hangs.length) return w.capture(w.piece(f.capture));
  if (f.defends) return w.defends(w.pieceOn(f.defends.piece, f.defends.square));
  if (f.castle) return w.castle;
  if (f.develops) return w.develops;
  if (f.check) return w.check;
  return '';
}

/** Cuánto material es: un peón, dos peones, una pieza, una torre, la dama. */
export function materialWords(cp: number, w: Words = t.review.story): string {
  const options: [number, string][] = [
    [100, w.material.pawn],
    [200, w.material.pawns],
    [300, w.material.piece],
    [500, w.material.rook],
    [900, w.material.queen],
  ];
  return options.reduce((a, b) => (Math.abs(b[0] - cp) < Math.abs(a[0] - cp) ? b : a))[1];
}

export function moveStory(input: StoryInput, w: Words = t.review.story): Story {
  const { cls, facts: f, before, after, best, second, reply } = input;
  const mood = CLASS_MOOD[cls];
  const bestSan = best?.san ?? '';
  const line = best && best.pvSan.length > 1 ? best.pvSan.slice(0, 3).join(' ') : '';
  const parts: string[] = [];
  const add = (s: string) => s && parts.push(s);

  switch (cls) {
    case 'book':
      add(w.book(input.opening));
      break;
    case 'forced':
      add(w.forced);
      break;
    case 'brilliant': {
      // El mate se cuenta desde antes de la jugada (el sacrificio es la primera del mate)
      const mateIn = before.mate !== null && before.mate > 0 ? before.mate : after.mate !== null && after.mate > 0 ? after.mate + 1 : null;
      add(w.brilliant(w.piece(f?.sacrifice?.piece ?? f?.piece ?? 'p'), mateIn));
      break;
    }
    case 'great': {
      const wp = second ? winPercent(second.eval) : 50;
      const e = w.secondEffect;
      const effect = wp < 25 ? e.loses : wp < 45 ? e.worse : wp < 60 ? e.equal : e.less;
      add(w.great(second?.san ?? '', effect));
      add(highlight(f, w));
      break;
    }
    case 'best':
      add(highlight(f, w) || w.engineMove);
      break;
    case 'excellent':
    case 'good':
      add(highlight(f, w));
      if (bestSan) add(w.preferred(bestSan));
      break;
    default: {
      // Imprecisión, error, fallo o error grave: la causa y lo que había que hacer
      const gain = f && f.bestGain >= 200 && f.playedGain < f.bestGain - 150 ? f.bestGain : 0;
      const bestMate = before.mate !== null && before.mate > 0 ? before.mate : null;
      if (cls === 'miss') {
        add(w.miss(bestSan, bestMate ? w.missMate(bestMate) : w.missGain(materialWords(gain || 200, w))));
        break;
      }
      let mentionsBest = false;
      if (after.mate !== null && after.mate < 0) add(w.allowsMate(-after.mate, reply?.san ?? null));
      else if (input.missedMate && bestMate) {
        add(w.missedMate(bestMate, bestSan));
        mentionsBest = true;
      } else if (f?.hangs.length) add(w.hangs(w.pieceOn(f.hangs[0].piece, f.hangs[0].square)));
      else if (gain) {
        add(w.missedGain(bestSan, materialWords(gain, w)));
        mentionsBest = true;
      }
      if (!mentionsBest && bestSan) add(w.better(bestSan, line));
    }
  }
  return { text: parts.join(' '), mood };
}

