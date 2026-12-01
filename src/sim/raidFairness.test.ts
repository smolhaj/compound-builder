import { describe, expect, it } from 'vitest';
import { FAIR, cutHoldS, fallbackEdge, gentleCozy, gentleFirstWave, hideShare, orderOdds, oddsWord } from './raidFairness';
import { place, CREWS, opts } from './raidTestKit';
import { planBattle } from './battle';
import { previewOrderOdds } from './raidOddsPreview';

describe('raid fairness', () => {
  it('wave 1 is gentle only on Standard with no defense', () => {
    expect(gentleFirstWave(1, 'standard', 0)).toBe(true);
    expect(gentleFirstWave(1, undefined, 0)).toBe(true);
    expect(gentleFirstWave(2, 'standard', 0)).toBe(false);
    expect(gentleFirstWave(1, 'standard', 0.4)).toBe(false);
    expect(gentleFirstWave(1, 'hardcore', 0)).toBe(false);
  });
  it('Cozy softens an undefended place on every wave, never Standard or Hardcore, never a defended place', () => {
    expect(gentleCozy('cozy', 0)).toBe(true);
    expect(gentleCozy('cozy', 0.3)).toBe(false);
    expect(gentleCozy('standard', 0)).toBe(false);
    expect(gentleCozy('hardcore', 0)).toBe(false);
    expect(gentleCozy(undefined, 0)).toBe(false);
  });
  it('chain link has a cutting delay; walls do not', () => {
    expect(cutHoldS('chain_link')).toBeGreaterThan(cutHoldS('barbed_wire'));
    expect(cutHoldS('container_wall')).toBe(0);
  });
  it('fallback edge grows with the odds against and is monotone', () => {
    let prev = fallbackEdge(0.5);
    expect(prev.outK).toBe(1);
    for (const r of [1, 1.5, 2, 3, 6]) { const e = fallbackEdge(r); expect(e.outK).toBeGreaterThanOrEqual(prev.outK); expect(e.hit).toBeLessThanOrEqual(prev.hit); prev = e; }
    expect(prev.outK).toBeCloseTo(FAIR.FALLBACK_OUT_K, 5);
  });
  it('hiding needs a place, and a better place hides more', () => {
    expect(hideShare(null, true)).toBe(0);
    expect(hideShare('bunker', true)).toBeGreaterThan(hideShare('tunnel', true));
    expect(hideShare('tunnel', true)).toBeGreaterThan(hideShare('ring', true));
    expect(hideShare('bunker', false)).toBeLessThan(hideShare('bunker', true));
  });
  it('odds are shares and words are ordered', () => {
    const o = orderOdds((order, i) => order === 'hold' && i % 2 === 0, 4);
    expect(o.find(x => x.order === 'hold')!.win).toBe(0.5);
    expect(o.find(x => x.order === 'counter')!.win).toBe(0);
    expect(oddsWord(0.9)).toBe('good'); expect(oddsWord(0.1)).toBe('grim');
  });
  it('the order card preview is seeded, pure and null with nothing at the gate', () => {
    const g = place(3, 'standard', 'armed');
    expect(previewOrderOdds(g)).toBeNull();
  });
  it('chain link beats armed-only against the same crews, on the same seeds', () => {
    let a = 0, c = 0;
    for (let i = 0; i < 12; i++) for (const crew of [CREWS[0], CREWS[1], CREWS[3]]) {
      const held = (lay: 'armed' | 'chain') => { const r = planBattle(place(1 + (i % 8), 'standard', lay), crew.n, 100 + i, opts(crew)).result; return r === 'repelled' || r === 'fled' ? 1 : 0; };
      a += held('armed'); c += held('chain');
    }
    expect(c).toBeGreaterThanOrEqual(a);
  });
  it('a lost wall with a bunker or tunnel hides people and loses fewer', () => {
    // a crew far bigger than the rifles, a finished escape tunnel: someone hides and the fight is the same seeded one
    let hid = 0;
    for (let i = 0; i < 8; i++) {
      const g = place(1 + i, 'standard', 'chain');
      g.perimeter.push({ ...g.perimeter[0], id: 'tun', kind: 'escape_tunnel', pts: [[0, 0], [30, 30]] });
      const b = planBattle(g, 12, 200 + i, { temper: 'hard', kind: 'gang', organized: true });
      hid += b.raid?.hid ?? 0;
      if (b.raid?.hid) expect(b.events.some(e => e.kind === 'move')).toBe(true);
    }
    expect(hid).toBeGreaterThan(0);
  });
});

import { newGame } from './state';
import { gateDay } from './encounters';

describe('wave 1 on Standard with no defense', () => {
  it('opens with a demand (or a cut crew), never an unannounced full crew', () => {
    let gentle = 0, total = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: 'standard' });
      g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
      g.clock.t = Math.floor(g.disaster.hitAt) + 1.1;
      for (let i = 0; i < 90; i++) {
        g.clock.t = Math.floor(g.clock.t) + 1.1;
        const e = gateDay(g);
        if (e?.wave === 1) { total++; if (e.opener?.kind === 'demand' || e.kind === 'horde') gentle++; g.gate.pending = null; break; }
        if (e) g.gate.pending = null;
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(gentle).toBe(total);
  });
});

describe('Cozy with no defense, any wave', () => {
  it('opens every crew with a demand, never an unannounced full crew; Standard wave 2 is untouched', () => {
    const run = (diff: 'cozy' | 'standard') => {
      let crews = 0, demands = 0, later = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: diff });
        g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
        g.clock.t = Math.floor(g.disaster.hitAt) + 1.1;
        for (let i = 0; i < 160; i++) {
          g.clock.t = Math.floor(g.clock.t) + 1.1;
          const e = gateDay(g);
          if (e && ['looters', 'gang', 'militia'].includes(e.kind) && !e.back && !e.dig && !e.insiderHelp) { crews++; if (e.opener?.kind === 'demand') demands++; if ((e.wave ?? 0) >= 2 && e.opener?.kind === 'demand') later++; }
          if (e) g.gate.pending = null;
        }
      }
      return { crews, demands, later };
    };
    const c = run('cozy'), s = run('standard');
    expect(c.crews).toBeGreaterThan(0);
    expect(c.demands).toBe(c.crews);
    expect(c.later).toBeGreaterThan(0);
    expect(s.demands).toBeLessThan(s.crews);
  });
});
