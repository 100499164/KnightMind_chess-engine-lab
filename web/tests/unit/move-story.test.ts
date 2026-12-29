import { describe, expect, it } from 'vitest';
import type { MoveFacts } from '../../src/engine/types';
import { en } from '../../src/i18n/en';
import { es } from '../../src/i18n/es';
import { materialWords, moveStory, type StoryInput } from '../../src/game/move-story';

const cp = (v: number) => ({ cp: v, mate: null });
const facts = (over: Partial<MoveFacts> = {}): MoveFacts => ({
  san: 'Nf3',
  piece: 'n',
  from: 'g1',
  to: 'f3',
  capture: null,
  check: false,
  mate: false,
  promotion: null,
  castle: false,
  onlyLegal: false,
  develops: false,
  hangs: [],
  sacrifice: null,
  fork: [],
  defends: null,
  bestGain: 0,
  playedGain: 0,
  ...over,
});
const base = (over: Partial<StoryInput>): StoryInput => ({
  cls: 'best',
  facts: facts(),
  before: cp(0),
  after: cp(0),
  best: { san: 'Nf3', pvSan: ['Nf3', 'Nc6', 'Bb5'] },
  second: null,
  reply: null,
  opening: null,
  missedMate: false,
  ...over,
});

describe('moveStory', () => {
  it('names the opening for book moves', () => {
    expect(moveStory(base({ cls: 'book', opening: 'Ruy Lopez' }), es.review.story).text).toBe('Teoría de aperturas: Ruy Lopez.');
  });

  it('describes a fork among the best moves', () => {
    const f = facts({ check: true, fork: [{ piece: 'k', square: 'e8' }, { piece: 'r', square: 'a8' }] });
    expect(moveStory(base({ facts: f }), en.review.story).text).toBe('Fork: the knight attacks the king and the rook at once.');
    expect(moveStory(base({ facts: f }), es.review.story).text).toBe('Horquilla: el caballo ataca a la vez el rey y la torre.');
  });

  it('explains a blunder that hangs the queen and gives the better move', () => {
    const story = moveStory(
      base({
        cls: 'blunder',
        facts: facts({ piece: 'q', hangs: [{ piece: 'q', square: 'd5', loss: 900 }] }),
        before: cp(30),
        after: cp(-800),
        best: { san: 'Qe2', pvSan: ['Qe2', 'Nf6', 'd3'] },
      }),
      en.review.story,
    );
    expect(story.text).toBe("Leaves the queen on d5 at the opponent's mercy. Qe2 was better (Qe2 Nf6 d3).");
    expect(story.mood).toBe('sad');
  });

  it('warns about allowing mate before anything else', () => {
    const story = moveStory(
      base({ cls: 'blunder', after: { cp: 0, mate: -1 }, reply: { san: 'Qh4#', pvSan: ['Qh4#'] } }),
      en.review.story,
    );
    expect(story.text).toMatch(/^Allows mate in 1, starting with Qh4#\./);
  });

  it('explains brilliant sacrifices, great only moves and misses', () => {
    const sac = facts({ piece: 'b', sacrifice: { piece: 'b', value: 220 } });
    expect(moveStory(base({ cls: 'brilliant', facts: sac, after: cp(280) }), en.review.story).text).toMatch(/^Sacrifices the bishop/);
    const great = moveStory(base({ cls: 'great', second: { san: 'O-O', pvSan: ['O-O'], eval: cp(-300) } }), en.review.story);
    expect(great.text).toMatch(/^The only good move: the next best, O-O, lost the game\./);
    const miss = moveStory(
      base({ cls: 'miss', facts: facts({ bestGain: 300, playedGain: 0 }), best: { san: 'Rxd5', pvSan: ['Rxd5'] } }),
      en.review.story,
    );
    expect(miss.text).toBe('The opponent had just erred and Rxd5 punished it by winning a piece.');
  });

  it('turns centipawns into words', () => {
    expect(materialWords(110, en.review.story)).toBe('a pawn');
    expect(materialWords(320, en.review.story)).toBe('a piece');
    expect(materialWords(880, es.review.story)).toBe('la dama');
  });
});
