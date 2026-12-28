import { describe, expect, it } from 'vitest';
import { MATED, flip, moveAccuracy, reviewMove, summarize, winPercent } from '../../src/game/review';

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
    expect(reviewMove({ before: cp(30), after: cp(10), isBest: false }).cls).toBe('good');
    expect(reviewMove({ before: cp(50), after: cp(-80), isBest: false }).cls).toBe('inaccuracy');
    expect(reviewMove({ before: cp(50), after: cp(-200), isBest: false }).cls).toBe('mistake');
    expect(reviewMove({ before: cp(50), after: cp(-500), isBest: false }).cls).toBe('blunder');
  });

  it('does not punish moves in already lost or won positions', () => {
    expect(reviewMove({ before: cp(-900), after: cp(-1200), isBest: false }).cls).toBe('good');
    expect(reviewMove({ before: cp(1500), after: cp(1100), isBest: false }).cls).toBe('good');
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
