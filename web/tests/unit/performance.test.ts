import { describe, expect, it } from 'vitest';
import { MIN_CONTESTED, performance } from '../../src/game/performance';
import type { MoveReview } from '../../src/game/review';

const cal = { slope: 40, intercept: -2400, r: 0.9, minElo: 300, maxElo: 1500 };
const move = (accuracy: number, contested = true, scored = true): MoveReview => ({
  loss: 0,
  accuracy,
  cls: 'good',
  missedMate: false,
  scored,
  contested,
});

describe('performance', () => {
  it('needs enough contested, scored moves', () => {
    expect(performance(Array.from({ length: MIN_CONTESTED - 1 }, () => move(90)), cal)).toBeNull();
    expect(performance(Array.from({ length: 20 }, () => move(90, false)), cal)).toBeNull();
    expect(performance(Array.from({ length: 20 }, () => move(90, true, false)), cal)).toBeNull();
  });

  it('maps accuracy onto the fitted line, rounded', () => {
    // -2400 + 40·85 = 1000
    expect(performance(Array.from({ length: 10 }, () => move(85)), cal)).toEqual({ elo: 1000, range: 'inside', moves: 10 });
  });

  it('ignores decided positions', () => {
    const reviews = [...Array.from({ length: 8 }, () => move(85)), ...Array.from({ length: 30 }, () => move(10, false))];
    expect(performance(reviews, cal)?.elo).toBe(1000);
  });

  it('clamps to the calibrated range', () => {
    expect(performance(Array.from({ length: 8 }, () => move(100)), cal)).toMatchObject({ elo: 1500, range: 'above' });
    expect(performance(Array.from({ length: 8 }, () => move(40)), cal)).toMatchObject({ elo: 300, range: 'below' });
  });
});
