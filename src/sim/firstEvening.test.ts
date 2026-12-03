import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { firstEveningTip } from './firstEvening';

/** The clock starts at 06:00 on day 0; hour h of day d is t = d + (h - 6) / 24. */
const at = (day: number, hour: number) => day + (hour - 6) / 24;

describe('first evening tip', () => {
  const g0 = () => { const g = newGame(11); g.structures = []; return g; };
  it('shows at dusk on the first day in camp', () => {
    const g = g0(); g.clock.t = at(0, 19);
    const tip = firstEveningTip(g);
    expect(tip?.id).toBe('first_evening');
    expect(tip?.line).toMatch(/cookfire/);
  });
  it('is not shown by day, at night after bedtime, or after the first days', () => {
    const g = g0();
    g.clock.t = at(0, 12); expect(firstEveningTip(g)).toBeNull();
    g.clock.t = at(0, 23.5); expect(firstEveningTip(g)).toBeNull();
    g.clock.t = at(5, 19); expect(firstEveningTip(g)).toBeNull();
  });
  it('is not shown once a home stands', () => {
    const g = g0(); g.clock.t = at(0, 19);
    g.structures.push({ id: 'h', kind: 'timber_cabin', x: 0, z: 0, rot: 0, finishedAt: 0 } as unknown as typeof g.structures[number]);
    // (a timber cabin is a home)
    expect(firstEveningTip(g)).toBeNull();
  });
});
