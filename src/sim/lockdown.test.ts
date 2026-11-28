import { describe, expect, it } from 'vitest';
import { afterEach } from 'vitest';
import { BEAT, beatReal, gateWasOpen, lockdownOptions, lockPose, planLockdown, type LockFacts } from './lockdown';

const base: LockFacts = { hour: 12, gate: true, sealed: false, guards: 0, vehicleAway: true, fight: true, seed: 1 };
afterEach(() => { lockdownOptions.force = null; });
const crew = [{ id: 'h_a', name: 'Elena' }, { id: 'h_b', name: 'Sam' }];
/** A seed whose roll says open for the given facts. */
const openSeed = (f: LockFacts): number => { for (let s = 1; s < 500; s++) if (gateWasOpen({ ...f, seed: s }).open) return s; throw new Error('none'); };

describe('lockdown rule', () => {
  it('is deterministic in the facts', () => {
    for (let s = 1; s < 40; s++) expect(planLockdown({ ...base, seed: s }, crew)).toEqual(planLockdown({ ...base, seed: s }, crew));
  });
  it('has nothing to shut when there is no gate, no fight, or the dome is sealed', () => {
    for (const f of [{ gate: false }, { fight: false }, { sealed: true }]) for (let s = 1; s < 60; s++) {
      const p = planLockdown({ ...base, ...f, seed: s }, crew);
      expect(p.openAtStart).toBe(false); expect(p.beat).toBeNull();
    }
  });
  it('open at the start: a beat of 20-40 game seconds is scheduled, inside the lead-in and complete before the fight', () => {
    const f = { ...base, seed: openSeed(base) };
    const p = planLockdown(f, crew);
    expect(p.openAtStart).toBe(true); expect(p.reason).toBe('vehicle');
    const b = p.beat!;
    expect(b.game).toBeGreaterThanOrEqual(20); expect(b.game).toBeLessThanOrEqual(40);
    expect(b.travel).toBeGreaterThanOrEqual(BEAT.travel[0]); expect(b.travel).toBeLessThanOrEqual(BEAT.travel[1]);
    expect(b.walkAt).toBeLessThan(b.closeAt); expect(b.closeAt).toBeLessThan(b.latchAt); expect(b.latchAt).toBeLessThan(b.lockedAt); expect(b.lockedAt).toBeLessThan(b.real);
    expect(beatReal(p)).toBe(b.real);
    expect(b.lines.map(l => l.text)).toContain('Locked.');
    expect(b.lines[0].text).toMatch(/Close it\. Now\./);
    // the lead-in is `len` seconds with the beat in its last `real`: the gate is shut and latched before the fight (the first frame of the fight) starts
    const len = 8 + b.real;
    expect(lockPose(p, 0, 'lead', len - 0.001, len).latched).toBe(true);
    expect(lockPose(p, 0, 'lead', len - 0.001, len).closed).toBe(1);
    expect(lockPose(p, 0, 'lead', 2, len).closed).toBe(0);
  });
  it('the gate eases shut over the travel and the latch drops after it', () => {
    const p = planLockdown({ ...base, seed: openSeed(base) }, crew), b = p.beat!, len = b.real + 5;
    const at = (bt: number) => lockPose(p, 0, 'lead', len - b.real + bt, len);
    expect(at(b.closeAt - 0.01).closed).toBe(0);
    const mid = at(b.closeAt + b.travel / 2);
    expect(mid.closed).toBeGreaterThan(0.3); expect(mid.closed).toBeLessThan(0.7); expect(mid.latched).toBe(false);
    expect(at(b.latchAt + 0.01).closed).toBe(1); expect(at(b.latchAt + 0.01).latched).toBe(true);
    let prev = -1; for (let k = 0; k <= 40; k++) { const c = at(b.real * k / 40).closed; expect(c).toBeGreaterThanOrEqual(prev - 1e-9); prev = c; }
  });
  it('shut at the start: no beat, shut and latched in every scene and segment', () => {
    const f = { ...base, hour: 2.25, guards: 1, vehicleAway: false, seed: 3 };
    const p = planLockdown(f, crew);
    expect(p.openAtStart).toBe(false); expect(p.beat).toBeNull(); expect(beatReal(p)).toBe(0);
    for (const scene of [0, 1, 2]) for (const seg of ['gap', 'lead', 'fight', 'tail'] as const) for (const t of [0, 1, 5]) {
      const q = lockPose(p, scene, seg, t, 9);
      expect(q.closed).toBe(1); expect(q.latched).toBe(true); expect(q.line).toBeNull();
    }
  });
  it('is shut from the fight on, in every later scene, even when it began open', () => {
    const p = planLockdown({ ...base, seed: openSeed(base) }, crew);
    for (const [scene, seg] of [[0, 'fight'], [0, 'tail'], [1, 'lead'], [1, 'fight'], [2, 'fight']] as const) { const q = lockPose(p, scene, 'fight' === seg ? seg : seg, 3, 9); expect(q.closed).toBe(1); expect(q.latched).toBe(true); }
  });
  it('owner decision: open at arrival only for a vehicle out on a run, and then not always', () => {
    // no vehicle out: never open, whatever the hour or the guards
    for (const hour of [2.25, 9, 12, 15, 21]) for (const guards of [0, 1]) for (let sd = 1; sd < 200; sd++) expect(gateWasOpen({ ...base, hour, guards, vehicleAway: false, seed: sd }).open).toBe(false);
    // a vehicle out in the day: sometimes (about a third), never at 3 AM
    const n = Array.from({ length: 300 }, (_, i) => gateWasOpen({ ...base, seed: i + 1 })).filter(x => x.open);
    expect(n.length).toBeGreaterThan(40); expect(n.length).toBeLessThan(160);
    expect(n.every(x => x.reason === 'vehicle')).toBe(true);
    for (let sd = 1; sd < 200; sd++) expect(gateWasOpen({ ...base, hour: 3, seed: sd }).open).toBe(false);
  });
  it('the working-day and forgotten-after-dark cases stay reachable through the QA override only', () => {
    lockdownOptions.force = 'open';
    expect(gateWasOpen({ ...base, vehicleAway: false, hour: 12 })).toEqual({ open: true, reason: 'daytime' });
    expect(gateWasOpen({ ...base, vehicleAway: false, hour: 2.25 })).toEqual({ open: true, reason: 'left_open' });
    const p = planLockdown({ ...base, vehicleAway: false, hour: 2.25 }, crew);
    expect(p.openAtStart).toBe(true); expect(p.beat).not.toBeNull();
    lockdownOptions.force = 'shut';
    expect(gateWasOpen({ ...base, seed: 5 }).open).toBe(false);
  });
  it('one person on the place calls and runs; none gives narration only', () => {
    const f = { ...base, seed: openSeed(base) };
    expect(planLockdown(f, [crew[0]]).beat!.runner?.id).toBe('h_a');
    const t = planLockdown(f, crew).beat!; expect(t.caller?.id).toBe('h_a'); expect(['h_a', 'h_b']).toContain(t.runner?.id);
    expect(planLockdown(f, []).beat!.runner).toBeUndefined();
  });
});
