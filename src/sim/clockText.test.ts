import { describe, expect, it } from 'vitest';
import { clockLabel, hourLabel } from './clockText';
import { clock } from '../ui/hud/dateText';
import { dateText } from './resumeRecap';
import { newGame } from './state';

const FILES = import.meta.glob<string>(['/src/sim/**/*.{ts,tsx}', '/src/ui/**/*.{ts,tsx}', '/src/manual/**/*.{ts,tsx}', '/src/store/**/*.ts'], { query: '?raw', import: 'default', eager: true });

describe('times of day', () => {
  it('are 12-hour, midnight and noon included', () => {
    expect([0, 6.05, 11.999, 12, 12.1, 18, 23.75, 24].map(clockLabel)).toEqual(['12:00 AM', '6:03 AM', '11:59 AM', '12:00 PM', '12:06 PM', '6:00 PM', '11:45 PM', '12:00 AM']);
    expect([0, 2, 12, 22, 24, 29].map(hourLabel)).toEqual(['12 AM', '2 AM', '12 PM', '10 PM', '12 AM', '5 AM']);
  });
  it('read the same on the HUD, the raid cards and the save list', () => {
    for (let h = 0; h < 24; h += 0.05) expect(clock(h)).toBe(clockLabel(h));
    const g = newGame(3); g.clock.t = 0.25;
    expect(dateText(g)).toMatch(/, 12:00 PM$/);
  });
  it('no player text states a 24-hour time', () => {
    const bad: string[] = [];
    for (const [f, src] of Object.entries(FILES)) {
      if (/\.test\.|\/soak\//.test(f)) continue;
      src.split('\n').forEach((line, i) => {
        const code = line.replace(/\/\*.*?\*\//g, '').replace(/(^|\s)\/\/.*$/, '');
        if (/^\s*(\*|\/\*)/.test(code)) return;
        if (/\b(?:[01]?\d|2[0-4]):[0-5]\d\b(?! ?[AP]M)|\}:00\b/.test(code) && /['"`>]/.test(code)) bad.push(`${f}:${i + 1} ${code.trim().slice(0, 120)}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
