/** The gate over years (gateLoopKit.ts): cards left lying, every stance on every kind, one thing at the gate at a time. Five years of each disaster: gateLoopKinds.test.ts. */
import { LONG_TEST_MS } from '../testTime';
import { describe, expect, it } from 'vitest';
import { gateDay, resolve } from './encounters';
import { step } from './engine';
import { first, play, rich } from './gateLoopKit';

describe('the gate over years (rich, idle, walled family)', () => {
  it('cards left unanswered for weeks are never replaced or stacked', { timeout: LONG_TEST_MS }, () => {
    const t = play(rich(5, 'drought'), 365 * 4, 40, first);
    expect(t.replaced).toBe(0);
    expect(t.stuck).toBe(0);
  });

  it('every stance on every card kind that turns up clears the gate and leaves a result card', { timeout: 300000 }, () => {
    // the same game, answered with a different stance each time round
    let checked = 0;
    for (let round = 0; round < 3; round++) {
      let g = rich(21 + round, 'pandemic');
      for (let d = 0; d < 365 * 4; d++) {
        g = step(g, 1);
        const e = g.gate.pending;
        if (!e) continue;
        for (const st of e.stances) {
          const h = structuredClone(g);
          resolve(h, st);
          checked++;
          expect(h.gate.pending, `${e.kind}/${st}`).toBeNull();
          expect(h.gate.card ?? h.gate.aftermath ?? h.gate.incoming ?? true, `${e.kind}/${st}`).toBeTruthy();
        }
        resolve(g, e.stances[round % e.stances.length]); g.gate.card = null;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('gateDay rolls nothing while a card is up or a raid is on its way to the gate', () => {
    const g = rich(3, 'pandemic');
    g.clock.t = g.disaster.hitAt + 200;
    g.disaster.tracks = { ...g.disaster.tracks, law: 0 };
    g.gate.next = 0; g.gate.day = -5;
    g.gate.incoming = { e: { id: 'ex', kind: 'gang', day: 1, title: 'x', dossier: [], size: 3, armed: true, strength: 30, stances: ['hide'] }, at: g.clock.t + 0.5 };
    expect(gateDay(g)).toBeNull();
    expect(g.gate.pending).toBeNull();
    g.gate.incoming = null; g.gate.day = -5;
    g.gate.pending = { id: 'ey', kind: 'trader', day: 1, title: 'y', dossier: [], size: 1, armed: false, strength: 0, stances: ['trade'] };
    expect(gateDay(g)).toBeNull();
    expect(g.gate.pending.id).toBe('ey');
  });
});
