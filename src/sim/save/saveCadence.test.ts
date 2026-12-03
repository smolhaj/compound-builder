import { describe, expect, it } from 'vitest';
import { AUTOSAVE_EVERY_MS, autosaveDue, savedAgo, savedStamp } from './saveCadence';

describe('autosaveDue', () => {
  const base = { lastSavedAt: 1_000, now: 1_000, playing: true, dirty: true };
  it('waits a full interval after the last save', () => {
    expect(autosaveDue({ ...base, now: 1_000 + AUTOSAVE_EVERY_MS - 1 })).toBe(false);
    expect(autosaveDue({ ...base, now: 1_000 + AUTOSAVE_EVERY_MS })).toBe(true);
  });
  it('saves at once when nothing has been saved this session', () => {
    expect(autosaveDue({ ...base, lastSavedAt: null })).toBe(true);
  });
  it('does not save a paused game, the title, or an unchanged state', () => {
    const late = { ...base, now: 1_000 + 10 * AUTOSAVE_EVERY_MS };
    expect(autosaveDue({ ...late, playing: false })).toBe(false);
    expect(autosaveDue({ ...late, dirty: false })).toBe(false);
  });
  it('honors a custom interval', () => {
    expect(autosaveDue({ ...base, now: 6_000, everyMs: 5_000 })).toBe(true);
  });
});

describe('savedAgo', () => {
  const now = 10_000_000;
  it('words each range', () => {
    expect(savedAgo(null, now)).toBe('Not saved yet');
    expect(savedAgo(now - 2_000, now)).toBe('Saved just now');
    expect(savedAgo(now - 30_000, now)).toBe('Saved 30 sec ago');
    expect(savedAgo(now - 120_000, now)).toBe('Saved 2 min ago');
    expect(savedAgo(now - 3 * 3_600_000, now)).toBe('Saved 3 hr ago');
    expect(savedAgo(now - 30 * 3_600_000, now)).toBe('Saved yesterday');
    expect(savedAgo(now - 72 * 3_600_000, now)).toBe('Saved 3 days ago');
  });
  it('never goes negative on clock skew', () => {
    expect(savedAgo(now + 5_000, now)).toBe('Saved just now');
  });
});

describe('savedStamp', () => {
  it('formats local time in 12-hour U.S. style', () => {
    expect(savedStamp(new Date(2026, 11, 3, 15, 42).getTime())).toBe('Dec 3, 3:42 PM');
    expect(savedStamp(new Date(2026, 0, 9, 0, 5).getTime())).toBe('Jan 9, 12:05 AM');
    expect(savedStamp(new Date(2026, 5, 1, 12, 0).getTime())).toBe('Jun 1, 12:00 PM');
  });
});
