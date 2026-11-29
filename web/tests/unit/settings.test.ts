import { beforeEach, describe, expect, it } from 'vitest';
import { CLOCK_PRESETS, DEFAULT_SETTINGS, clockOf, loadSettings, saveSettings } from '../../src/game/settings';

describe('game settings', () => {
  beforeEach(() => localStorage.clear());

  it('falls back to the defaults when nothing is stored or the data is corrupt', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    localStorage.setItem('game-settings-v1', '{not json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('returns a copy, so changing it does not touch the defaults', () => {
    const s = loadSettings();
    s.aids.evalBar = false;
    expect(DEFAULT_SETTINGS.aids.evalBar).toBe(true);
  });

  it('round-trips through localStorage', () => {
    const s = loadSettings();
    s.hints = -1;
    s.allowUndo = false;
    s.blind.notation = 'en';
    saveSettings(s);
    expect(loadSettings()).toEqual(s);
  });

  it('fills in options added after the settings were saved', () => {
    localStorage.setItem('game-settings-v1', JSON.stringify({ hints: 0, aids: { arrows: false } }));
    const s = loadSettings();
    expect(s.hints).toBe(0);
    expect(s.aids.arrows).toBe(false);
    expect(s.aids.evalBar).toBe(DEFAULT_SETTINGS.aids.evalBar);
    expect(s.blind).toEqual(DEFAULT_SETTINGS.blind);
  });

  it('resolves the clock from the preset or the custom setting', () => {
    const s = loadSettings();
    expect(clockOf(s)).toBeNull();
    s.clockPreset = 'blitz';
    expect(clockOf(s)).toEqual(CLOCK_PRESETS.find((p) => p.id === 'blitz')!.clock);
    s.clockPreset = 'custom';
    s.customClock = { baseMs: 120_000, incMs: 1_000 };
    expect(clockOf(s)).toEqual({ baseMs: 120_000, incMs: 1_000 });
  });
});
