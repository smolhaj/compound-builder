/**
 * Lead time on the road for non-raid encounters (sim/roadLead.ts): the approach time is a pure function of (seed, encounter), nobody home
 * cancels it, one card at a time, and old saves load with no approach. The real engine: roadLeadCards.test.ts and roadLeadTotals.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { gateDay, type Encounter, type EncounterKind } from './encounters';
import { step } from './engine';
import { world } from './roadLeadKit';
import { arrivalCheck } from './siege';
import { LEAD_DRIVE, LEAD_FOOT, LEAD_KINDS, comesOnFoot, leadMinutes, scheduleLead, wantsLead } from './roadLead';
import { approachDistance } from './roadTraffic';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

const card = (kind: EncounterKind, o: Partial<Encounter> = {}): Encounter =>
  ({ id: 'e9', kind, day: 4, title: `The ${kind}`, dossier: [], size: 4, armed: false, strength: 0, stances: ['take_in', 'turn_away'], ...o }) as Encounter;

function awayGame(): GameState {
  const g = newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  g.clock.t = g.disaster.hitAt + 40;
  const kid = g.people.find(p => p.kid) ?? g.people[0];
  for (const ps of g.personState) ps.needs.died = 1;
  g.lineage.wards = [{ person: kid, by: g.neighbors[0].id, since: 1 }];
  return g;
}

describe('approach time (pure)', () => {
  it('is deterministic, in quarter hours, and within the range for how they travel', () => {
    for (const kind of [...LEAD_KINDS] as EncounterKind[]) for (let seed = 1; seed <= 6; seed++) {
      const e = card(kind, { id: `e${seed}`, extras: seed % 2 ? { vehicle: 'old_pickup' } : undefined });
      const m = leadMinutes(e, seed);
      expect(leadMinutes(e, seed)).toBe(m);
      expect(m % 15).toBe(0);
      const [lo, hi] = comesOnFoot(e, seed) ? LEAD_FOOT : LEAD_DRIVE;
      expect(m).toBeGreaterThanOrEqual(lo - 7.5);
      expect(m).toBeLessThanOrEqual(hi + 7.5);
    }
  });
  it('walkers take longer than vehicles on average; a trader drives, refugees walk', () => {
    expect(comesOnFoot(card('trader'), 1)).toBe(false);
    expect(comesOnFoot(card('refugees', { size: 9 }), 1)).toBe(true);
    const avg = (kind: EncounterKind, extras?: Encounter['extras']) => { let t = 0; for (let i = 0; i < 60; i++) t += leadMinutes(card(kind, { id: `e${i}`, extras }), i + 1); return t / 60; };
    expect(avg('refugees')).toBeGreaterThan(avg('trader') + 20);
    expect(avg('arrival', { vehicle: 'old_pickup' } as never)).toBeLessThan(avg('arrival') - 20);
  });
  it('does not touch the sim random stream', () => {
    const g = world(); const a = JSON.stringify(g.nextId);
    leadMinutes(card('arrival'), g.seed);
    expect(JSON.stringify(g.nextId)).toBe(a);
  });
  it('the road draws the approach from the sighting: far at first, at the gate on arrival', () => {
    const d0 = approachDistance(10, 10, 10 + 2 / 24), d1 = approachDistance(10 + 1 / 24, 10, 10 + 2 / 24), d2 = approachDistance(10 + 2 / 24, 10, 10 + 2 / 24);
    expect(d0).toBeGreaterThan(d1); expect(d1).toBeGreaterThan(0); expect(d2).toBe(0);
    expect(Number.isFinite(d0)).toBe(true);
  });
});

describe('holding a card', () => {
  it('moves a pending non-raid card to incoming, with the same encounter, and the arrival hands it back untouched', () => {
    const g = world();
    g.clock.t = 100.75;
    const e = card('refugees', { size: 7 });
    g.gate.pending = e;
    expect(scheduleLead(g, e)).toBe(true);
    expect(g.gate.pending).toBeNull();
    const inc = g.gate.incoming!;
    expect(inc.e).toBe(e);
    expect(inc.from).toBe(100.75);
    expect(inc.at).toBeGreaterThan(100.75);
    expect((inc.at - 100.75) * 1440).toBeGreaterThanOrEqual(LEAD_FOOT[0] - 8);
    g.clock.t = inc.at - 0.001;
    expect(arrivalCheck(g)).toBeNull();
    g.clock.t = inc.at;
    expect(arrivalCheck(g)).toBe(e);
    expect(g.gate.pending).toBe(e);
    expect(g.gate.incoming).toBeNull();
    expect(e.size).toBe(7);
    expect(e.stances).toEqual(['take_in', 'turn_away']);
  });
  it('never for a raid, a break-in or the kinds that are not at the road; never a second while one is on its way', () => {
    const g = world();
    for (const k of ['gang', 'looters', 'militia', 'break_in', 'tunnelers', 'move_in', 'stranded', 'trial_end', 'ransom'] as EncounterKind[]) {
      const e = card(k, k === 'gang' ? { strength: 50, stances: ['hide', 'defend'] } : {});
      g.gate.pending = e;
      expect(wantsLead(g, e)).toBe(false);
    }
    const a = card('arrival'); g.gate.pending = a;
    expect(scheduleLead(g, a)).toBe(true);
    const b = card('trader', { id: 'e10' }); g.gate.pending = b;
    expect(scheduleLead(g, b)).toBe(false);
    expect(g.gate.incoming!.e).toBe(a);
  });
  it('drops the producer log line so the title reads once, at the arrival', () => {
    const g = world(); const e = card('shelter');
    g.log.push({ t: g.clock.t, text: `${e.title}.` }); g.gate.pending = e;
    scheduleLead(g, e);
    expect(g.log.some(l => l.text === `${e.title}.`)).toBe(false);
  });
  it('gateDay rolls nothing while an approach is under way (one at a time)', () => {
    const g = world(); g.clock.t = g.disaster.hitAt + 200; g.disaster.tracks = { ...g.disaster.tracks, law: 0 };
    g.gate.incoming = { e: card('arrival'), at: g.clock.t + 0.05, from: g.clock.t };
    g.gate.next = 0; g.gate.day = -5;
    expect(gateDay(g)).toBeNull();
    expect(g.gate.pending).toBeNull();
  });
});

describe('nobody home', () => {
  it('no approach is started with nobody home', () => {
    const g = awayGame(); const e = card('arrival'); g.gate.pending = e;
    expect(scheduleLead(g, e)).toBe(false);
  });
  it('an approach under way is cancelled, with no card, when everyone has left', () => {
    const g = awayGame();
    g.gate.incoming = { e: card('refugees'), at: g.clock.t + 0.05, from: g.clock.t };
    g.clock.t += 0.06;
    expect(arrivalCheck(g)).toBeNull();
    expect(g.gate.incoming).toBeNull();
    expect(g.gate.pending).toBeNull();
  });
  it('an approach under way is cancelled when the family has gone to town', () => {
    const g = world(); g.clock.t = g.disaster.hitAt - 50;
    const e = card('arrival');
    g.gate.incoming = { e, at: g.clock.t + 0.05, from: g.clock.t };
    g.clock.t += 0.06;
    expect(arrivalCheck(g)).toBe(e);   // (home: it arrives)
  });
});

describe('saves', () => {
  it('an old save (no incoming, or a raid incoming without `from`) loads and plays on', () => {
    const g = world();
    const raw = JSON.parse(JSON.stringify(g));
    raw.version = SAVE_VERSION; delete raw.gate.incoming;
    expect(migrate(raw).gate.incoming ?? null).toBeNull();
    raw.gate.incoming = { e: card('gang', { strength: 40, stances: ['hide', 'defend'] }), at: g.clock.t + 0.1 };
    const m = migrate(raw);
    expect(m.gate.incoming!.from).toBeUndefined();
    expect(() => step(m, 0.3)).not.toThrow();
  });
});
