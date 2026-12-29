import { describe, expect, it } from 'vitest';
import { MATED, flip, moveAccuracy, phaseAccuracy, phaseOf, reviewMove, summarize, winPercent } from '../../src/game/review';

const cp = (v: number) => ({ cp: v, mate: null });

describe('win percentage', () => {
  it('is 50 for an equal position and symmetric', () => {
    expect(winPercent(cp(0))).toBeCloseTo(50);
    expect(winPercent(cp(300)) + winPercent(cp(-300))).toBeCloseTo(100);
    expect(winPercent(cp(300))).toBeGreaterThan(75);
  });
  it('treats mates as certain', () => {
    expect(winPercent({ cp: 0, mate: 3 })).toBe(100);
    expect(winPercent({ cp: 0, mate: -2 })).toBe(0);
    expect(winPercent(MATED)).toBe(0);
    expect(winPercent(flip(MATED))).toBe(100);
  });
  it('flips the point of view', () => {
    expect(flip({ cp: 120, mate: null })).toEqual({ cp: -120, mate: null });
    expect(flip({ cp: 0, mate: 2 })).toEqual({ cp: -0, mate: -2 });
    expect(flip(MATED)).toEqual({ cp: 1, mate: 0 });
  });
});

describe('move accuracy', () => {
  it('is 100 for no loss and falls quickly with the loss', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 0);
    expect(moveAccuracy(10)).toBeLessThan(70);
    expect(moveAccuracy(100)).toBe(0);
  });
});

describe('reviewMove', () => {
  it('marks the engine move as best', () => {
    expect(reviewMove({ before: cp(40), after: cp(10), isBest: true })).toMatchObject({ cls: 'best', loss: 0, accuracy: 100 });
  });

  it('classifies by lost winning chances', () => {
    expect(reviewMove({ before: cp(30), after: cp(10), isBest: false }).cls).toBe('excellent');
    expect(reviewMove({ before: cp(60), after: cp(-10), isBest: false }).cls).toBe('good');
    expect(reviewMove({ before: cp(50), after: cp(-80), isBest: false }).cls).toBe('inaccuracy');
    expect(reviewMove({ before: cp(50), after: cp(-200), isBest: false }).cls).toBe('mistake');
    expect(reviewMove({ before: cp(50), after: cp(-500), isBest: false }).cls).toBe('blunder');
  });

  it('does not punish moves in already lost or won positions', () => {
    expect(reviewMove({ before: cp(-900), after: cp(-1200), isBest: false }).cls).toBe('excellent');
    expect(reviewMove({ before: cp(1500), after: cp(1100), isBest: false }).cls).toBe('excellent');
  });

  it('counts a missed forced mate as at least a mistake', () => {
    const r = reviewMove({ before: { cp: 0, mate: 2 }, after: cp(1500), isBest: false });
    expect(r.missedMate).toBe(true);
    expect(r.cls).toBe('mistake');
  });

  it('a blunder that allows mate', () => {
    expect(reviewMove({ before: cp(0), after: { cp: 0, mate: -1 }, isBest: false }).cls).toBe('blunder');
  });
});

describe('special classes', () => {
  const facts = (over: Partial<{ onlyLegal: boolean; sacrifice: { value: number } | null; bestGain: number; playedGain: number }> = {}) => ({
    onlyLegal: false,
    sacrifice: null,
    bestGain: 0,
    playedGain: 0,
    ...over,
  });

  it('forced moves and book moves do not count for accuracy', () => {
    const forced = reviewMove({ before: cp(0), after: cp(-50), isBest: false, facts: facts({ onlyLegal: true }) });
    expect(forced).toMatchObject({ cls: 'forced', scored: false });
    expect(reviewMove({ before: cp(20), after: cp(0), isBest: false, book: true })).toMatchObject({ cls: 'book', scored: false });
  });

  it('a clear error is not excused by theory', () => {
    expect(reviewMove({ before: cp(0), after: { cp: 0, mate: -1 }, isBest: false, book: true }).cls).toBe('blunder');
  });

  it('a sound sacrifice is brilliant, but not when already winning or when it loses', () => {
    const sac = facts({ sacrifice: { value: 220 } });
    expect(reviewMove({ before: cp(250), after: cp(250), isBest: true, facts: sac }).cls).toBe('brilliant');
    expect(reviewMove({ before: cp(1200), after: cp(1200), isBest: true, facts: sac }).cls).toBe('best');
    expect(reviewMove({ before: cp(-400), after: cp(-400), isBest: true, facts: sac }).cls).toBe('best');
  });

  it('the only good move is great, unless it is a plain recapture', () => {
    const input = { before: cp(50), after: cp(50), isBest: true, second: cp(-250) };
    expect(reviewMove(input).cls).toBe('great');
    expect(reviewMove({ ...input, recapture: true }).cls).toBe('best');
    expect(reviewMove({ ...input, second: cp(20) }).cls).toBe('best');
    // Si la segunda mejor también gana de sobra, no era la única
    expect(reviewMove({ before: { cp: 0, mate: 2 }, after: { cp: 0, mate: 2 }, isBest: true, second: cp(900) }).cls).toBe('best');
  });

  it('not punishing an opponent error is a miss', () => {
    const input = { before: cp(400), after: cp(50), isBest: false, facts: facts({ bestGain: 300, playedGain: 0 }) };
    expect(reviewMove({ ...input, opponentErred: true }).cls).toBe('miss');
    expect(reviewMove(input).cls).toBe('mistake');
    // Si además deja la partida perdida, es un error a secas
    expect(reviewMove({ ...input, after: cp(-300), opponentErred: true }).cls).toBe('blunder');
  });
});

describe('phases', () => {
  it('tells the phase from the material left and the move number', () => {
    expect(phaseOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 0)).toBe('opening');
    expect(phaseOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 30)).toBe('middlegame');
    expect(phaseOf('4k3/pp3r2/8/8/8/8/PP2R3/4K1N1 w - - 0 40', 80)).toBe('endgame');
  });
  it('averages accuracy per phase', () => {
    const rs = [reviewMove({ before: cp(0), after: cp(0), isBest: true }), reviewMove({ before: cp(0), after: cp(-600), isBest: false })];
    const acc = phaseAccuracy(rs, ['opening', 'endgame']);
    expect(acc.opening).toBe(100);
    expect(acc.middlegame).toBeNull();
    expect(acc.endgame!).toBeLessThan(30);
  });
});

describe('summarize', () => {
  it('averages accuracy and counts classes', () => {
    const s = summarize([
      reviewMove({ before: cp(0), after: cp(0), isBest: true }),
      reviewMove({ before: cp(0), after: cp(-600), isBest: false }),
    ]);
    expect(s.moves).toBe(2);
    expect(s.counts.best).toBe(1);
    expect(s.counts.blunder).toBe(1);
    expect(s.accuracy).toBeGreaterThan(50); // (100 + ≈15) / 2
    expect(s.accuracy).toBeLessThan(65);
    expect(summarize([]).accuracy).toBe(0);
  });
});
