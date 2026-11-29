import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChessClock, engineBudget, formatClock } from '../../src/game/clock';

describe('formatClock', () => {
  it('shows tenths under ten seconds', () => {
    expect(formatClock(9_400)).toBe('0:09.4');
    expect(formatClock(0)).toBe('0:00.0');
  });
  it('shows minutes and hours', () => {
    expect(formatClock(245_000)).toBe('4:05');
    expect(formatClock(3_750_000)).toBe('1:02:30');
  });
});

describe('engineBudget', () => {
  it('spends a fraction of the remaining time plus most of the increment', () => {
    expect(engineBudget(300_000, 0)).toBe(10_000);
    expect(engineBudget(60_000, 2_000)).toBe(3_600);
  });
  it('never takes more than a quarter of the clock nor less than 50 ms', () => {
    expect(engineBudget(1_000, 10_000)).toBe(250);
    expect(engineBudget(10, 0)).toBe(50);
  });
});

describe('ChessClock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down only for the side to move and adds the increment', () => {
    const clock = new ChessClock({ baseMs: 60_000, incMs: 2_000 }, () => {}, () => {});
    clock.start('white');
    vi.advanceTimersByTime(5_000);
    expect(clock.timeLeft('white')).toBeCloseTo(55_000, -2);
    expect(clock.timeLeft('black')).toBe(60_000);

    clock.moved('white');
    expect(clock.active).toBe('black');
    expect(clock.timeLeft('white')).toBeCloseTo(57_000, -2);
    vi.advanceTimersByTime(1_000);
    expect(clock.timeLeft('black')).toBeCloseTo(59_000, -2);
    clock.dispose();
  });

  it('keeps the time while paused', () => {
    const clock = new ChessClock({ baseMs: 10_000, incMs: 0 }, () => {}, () => {});
    clock.start('black');
    vi.advanceTimersByTime(3_000);
    clock.pause();
    vi.advanceTimersByTime(30_000);
    expect(clock.timeLeft('black')).toBeCloseTo(7_000, -2);
    expect(clock.active).toBeNull();
  });

  it('flags the side whose time runs out, once', () => {
    const onFlag = vi.fn();
    const clock = new ChessClock({ baseMs: 1_000, incMs: 0 }, () => {}, onFlag);
    clock.start('white');
    vi.advanceTimersByTime(1_500);
    expect(onFlag).toHaveBeenCalledTimes(1);
    expect(onFlag).toHaveBeenCalledWith('white');
    expect(clock.timeLeft('white')).toBe(0);
    clock.start('black'); // tras caer la bandera el reloj no vuelve a arrancar
    expect(clock.active).toBeNull();
  });
});
