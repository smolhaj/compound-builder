/**
 * Everything that uses the county road, on every way the road may come past (docs/layout/variety.md, regions139.md): ambient traffic, the day's passers-by, the people who
 * come to the gate, a raid on its way and the delivery truck. Each is run to the end on the real renderer over level ground: it is on the pavement (or, on foot, its verge),
 * it turns where the road turns, it never drives past a road's end, and it arrives. The same on built places, with buildings, creeks and trees: roadMovers.test.ts beside it.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LONG_TEST_MS } from '../../testTime';
import { FACINGS } from '../../sim/compass';
import type { Encounter } from '../../sim/encounters';
import type { RoadLay } from '../../sim/layout';
import type { RegionId } from '../../sim/regions';
import { LANE, LEAD, LENGTH, partyForEncounter, type MemberKind, type RoadParty } from '../../sim/roadTraffic';
import { leadMinutes } from '../../sim/roadLead';
import { freshRoad, passesOfDay } from '../../sim/roadPassers';
import { CLASSIC } from '../../sim/site';
import { newGame, type GameState } from '../../sim/state';
import { installFakeDom } from './fakeDom';
import { offPavement } from './roadMovers';
import { DeliveryTruck } from '../DeliveryTruck';
import { countyRoad, roadAt, type CountyRoad } from '../region/countyRoad';
import { RoadTraffic } from '../RoadTraffic';
import { cornerCrossroads } from '../region/crossroads';

installFakeDom();
const ROADS: Array<RoadLay | undefined> = [undefined, 'bendL', 'bendR', 'cornerL', 'cornerR', 'across', 'teeL', 'teeR', 'deadL', 'deadR'];
const REGIONS: RegionId[] = ['appalachia', 'plains', 'ozarks', 'mountain_west'];
const GATE = 30, SEED = 9;
const flat = (): number => 0;
const afoot = (k: string): boolean => /^walker|^cart|^bicycle/.test(k);

interface Rig { c: CountyRoad; rl: RoadTraffic; g: GameState; tag: string; step(dt?: number): void }
function rig(region: RegionId, road: RoadLay | undefined, i = 0): Rig {
  const facing = FACINGS[i % 4], layout = { facing, ...(road ? { road } : {}) };
  const c = countyRoad(region, SEED, layout), rl = new RoadTraffic(new THREE.Scene(), c, flat);
  const g = newGame(SEED, undefined, undefined, { site: { ...CLASSIC, region, creek: false, layout } });
  rl.setGate(GATE); rl.setQuality('high');
  return { c, rl, g, tag: `${region} ${road ?? 'straight'} facing ${facing}`, step: (dt = 0.1) => rl.update(dt, g, 1, { x: c.x(GATE), z: GATE }, 0) };
}
/** Every rig: ten roads by four regions, the facings dealt round. */
const rigs = (regions = REGIONS): Rig[] => regions.flatMap((r, i) => ROADS.map((road, k) => rig(r, road, i + k)));
/** Weekday, half past seven in the morning, September: the busy hour. */
const busy = (g: GameState): void => { g.clock.startDoy = 250; let d = 0; while (new Date(Date.UTC(g.clock.startYear, 0, 250 + d)).getUTCDay() !== 3) d++; g.clock.t = d + 1.5 / 24; };

/** Vehicles on the pavement with all four corners, people within the verge, nobody past a dead end, every nose along the road. */
function check(r: Rig, when: string): void {
  for (const d of r.rl.drawnNow()) {
    const half = afoot(d.kind) ? 0 : LENGTH[d.kind as MemberKind] / 2, off = Math.max(...[-1, 0, 1].map(k => offPavement(r.c, d.x + Math.sin(d.yaw) * half * k, d.z + Math.cos(d.yaw) * half * k)));
    // (who stops at the gate pulls off onto the verge; a rig 60 ft long swings its tail over the shoulder on the corner of a T)
    const tol = /waiting/.test(when) || afoot(d.kind) ? 0.45 : d.kind === 'semi' || d.kind === 'bus' ? 0.35 : 0.02;
    if (off > tol) expect.fail(`${r.tag}, ${when}: ${d.kind} at (${d.x.toFixed(1)}, ${d.z.toFixed(1)}) is ${off.toFixed(2)} off the road`);
  }
}
type Drawn = ReturnType<RoadTraffic['drawnNow']>[number];
/** Do two vehicles stand in each other (their bodies as drawn, mirrors in)? */
const HALF_W: Partial<Record<string, number>> = { bus: 0.21, semi: 0.2, flatbed: 0.24, military: 0.18, rv: 0.18, raider: 0.18, pickup: 0.18 };
function overlap(a: Drawn, b: Drawn): boolean {
  const la = LENGTH[a.kind as MemberKind] / 2 - 0.03, lb = LENGTH[b.kind as MemberKind] / 2 - 0.03, W = (d: Drawn): number => HALF_W[d.kind] ?? 0.155, dx = b.x - a.x, dz = b.z - a.z;
  if (Math.hypot(dx, dz) > la + lb + 0.4) return false;
  const ax = (y: number): Array<[number, number]> => [[Math.sin(y), Math.cos(y)], [Math.cos(y), -Math.sin(y)]], A = ax(a.yaw), B = ax(b.yaw);
  return [...A, ...B].every(([ux, uz]) => { const ext = (F: Array<[number, number]>, l: number, w: number): number => l * Math.abs(F[0][0] * ux + F[0][1] * uz) + w * Math.abs(F[1][0] * ux + F[1][1] * uz); return Math.abs(dx * ux + dz * uz) < ext(A, la, W(a)) + ext(B, lb, W(b)); });
}
function crashes(r: Rig, when: string): void {
  const cars = r.rl.drawnNow().filter(d => !afoot(d.kind));
  cars.forEach((a, i) => { for (const b of cars.slice(i + 1)) if (overlap(a, b)) expect.fail(`${r.tag}, ${when}: a ${a.kind} at (${a.x.toFixed(2)}, ${a.z.toFixed(2)}) is in a ${b.kind} at (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`); });
}

describe('ambient traffic', () => {
  it('is as busy on every road shape as on the old straight one, over the same hours', { timeout: LONG_TEST_MS }, () => {
    // (the "no car at all on a new layout" report: the spawn clock runs in real seconds of the open world, not in game time, so a harness that jumps the clock sees none)
    for (const region of ['ozarks', 'plains'] as RegionId[]) {
      const count = (road: RoadLay | undefined, k: number): { spawned: number; seen: number } => {
        const r = rig(region, road, k), ids = new Set<string>(); let seen = 0;
        busy(r.g); r.rl.setQuality('high');
        for (let i = 0; i < 3000; i++) { r.step(0.1); for (const l of (r.rl as unknown as { _live: Array<{ spec: RoadParty }> })._live) ids.add(l.spec.id); if (r.rl.stats.drawn) seen++; }
        r.rl.dispose();
        return { spawned: ids.size, seen };
      };
      const old = count(undefined, 0);
      expect(old.spawned, 'five minutes at half past seven').toBeGreaterThan(8);
      ROADS.slice(1).forEach((road, k) => { const n = count(road, k); expect(n.spawned, `${region} ${road}`).toBe(old.spawned); expect(n.seen, `${region} ${road}: frames with a car in sight`).toBeGreaterThan(1000); });
    }
  });
  it('keeps to the pavement, turns with the road and is never past its end', { timeout: LONG_TEST_MS }, () => {
    for (const r of rigs()) {
      busy(r.g);
      const last = new Map<string, [number, number]>();
      let n = 0;
      for (let i = 0; i < 1500; i++) {
        r.step();
        n += r.rl.stats.drawn; check(r, `second ${i / 10}`); crashes(r, `second ${i / 10}`);
        // the lead's speed over the ground is the speed it was given, on a bend too
        for (const l of (r.rl as unknown as { _live: Array<{ spec: RoadParty; z: number }> })._live) {
          const p = roadAt(r.c, l.z), q = last.get(l.spec.id);
          if (q) expect(Math.hypot(p[0] - q[0], p[1] - q[1]), `${r.tag}: ${l.spec.id} step`).toBeLessThan(l.spec.speed * 0.1 * 1.35 + 0.02);
          last.set(l.spec.id, p);
        }
      }
      expect(n, r.tag).toBeGreaterThan(0);
      r.rl.dispose();
    }
  });
  it('no car drives through another: a tractor is followed at its own pace, at 1x and at fast-forward', { timeout: LONG_TEST_MS }, () => {
    for (const [k, road] of [undefined, 'bendL', 'teeR'].entries()) for (const speed of [1, 4]) {
      const r = rig('plains', road as RoadLay | undefined, k), cam = { x: r.c.x(GATE), z: GATE };
      let tractors = 0;
      for (let d = 0; d < 4; d++) { busy(r.g); r.g.clock.t += 0.2; for (let i = 0; i < 1500; i++) { r.rl.update(0.1, r.g, speed, cam, 0); crashes(r, `${speed}x step ${i}`); tractors += r.rl.drawnNow().filter(q => q.kind === 'tractor').length; } }
      expect(tractors, `${r.tag}: a tractor came by`).toBeGreaterThan(0);
      r.rl.dispose();
    }
  });
  it('a rig and the traffic it meets do not share the corner of a T', () => {
    for (const road of ['teeL', 'teeR'] as const) for (const lead of [-4, 0, 4]) for (const rigDir of [1, -1]) {
      const r = rig('ozarks', road), T = r.c.end!, cam = { x: r.c.x(T.z), z: T.z };
      const put = (kind: MemberKind, dir: 1 | -1, back: number): number => (r.rl as unknown as { _live: unknown[] })._live.push({ spec: { id: kind, cls: 'qa', dir, speed: 4.5, lights: true, heads: 1, members: [{ kind, gap: 0, lat: -dir * LANE, tint: 0.3, riders: 0, loaded: false }] }, z: T.z - dir * back, speed: 4.5, t: 0, fade: 1 });
      r.g.clock.t = 0.8; r.step(0.01); expect(r.rl.stats.parties).toBe(0);   // (the first frame of a game clears the road)
      put('semi', rigDir as 1 | -1, 14); put('sedan', -rigDir as 1 | -1, 14 + lead);
      const seen = new Set<string>();
      for (let i = 0; i < 160; i++) { r.rl.update(0.05, r.g, 1, cam, 0); crashes(r, `rig ${rigDir}, the car ${lead} behind, step ${i}`); for (const l of (r.rl as unknown as { _live: Array<{ spec: RoadParty; z: number }> })._live) if ((l.z - T.z) * l.spec.dir > 5) seen.add(l.spec.id); }
      expect([...seen].sort(), `${road} ${lead} ${rigDir}: both got round`).toEqual(expect.arrayContaining(['sedan', 'semi']));
      r.rl.dispose();
    }
  });
  it('a car goes round a dead one', () => {
    for (const dir of [1, -1] as const) for (const r of rigs(['ozarks'])) {
      Object.assign(r.g.disaster, { kind: 'solar_flare', phase: 'collapse', hitAt: 0 });
      Object.assign(r.g.disaster.tracks, { fuel: 0, law: 0, grid: 0, deliveries: 0 });
      r.g.clock.t = 20; r.rl.freeze(true); r.step();
      for (let z = GATE - 90; z <= GATE + 90; z += 0.25) {
        r.rl.qaSet([{ spec: { id: 'q', cls: 'traffic', dir, speed: 5, lights: true, heads: 1, members: [{ kind: 'sedan', gap: 0, lat: -dir * LANE, tint: 0.3, riders: 0, loaded: false }] }, z }]);
        r.step(0.01); crashes(r, `dir ${dir}`);
      }
      r.rl.dispose();
    }
  });
  it('past a roadblock everybody takes the open lane, one way at a time, and nobody drives through it', { timeout: LONG_TEST_MS }, () => {
    for (const r of rigs(['ozarks', 'plains'])) {
      const works = [{ z: GATE - 18, half: 1.2 }, { z: GATE + 14, half: 0.6 }], cam = { x: r.c.x(GATE), z: GATE };
      r.rl.setWorks(works); busy(r.g);
      const through = new Set<string>();
      let met = 0;
      for (let i = 0; i < 2400; i++) {
        // (busier than life: a car, a bus or a rig each way every ten seconds or so)
        const dead = r.c.end?.kind === 'dead';
        if (i % 110 === 0 && !dead) { const d = i % 220 ? 1 : -1; r.rl.qaDrive(i % 330 ? 'sedan' : i % 660 ? 'bus' : 'semi', GATE - d * 55, d, 2 + (i % 4) * 0.8); }
        r.rl.update(0.1, r.g, 1, cam, 0);
        check(r, `works, second ${i / 10}`); crashes(r, `works, second ${i / 10}`);
        for (const o of works) for (const d of r.rl.drawnNow()) {
          if (Math.abs(d.z - o.z) > o.half + 0.1) continue;
          const half = afoot(d.kind) ? 0.04 : HALF_W[d.kind] ?? 0.155, lat = (d.x - r.c.x(d.z)) * Math.cos(Math.atan(r.c.x(d.z + 0.5) - r.c.x(d.z - 0.5)));
          met++;
          if (lat + half > 0.09) expect.fail(`${r.tag}, second ${i / 10}: ${d.kind} at ${lat.toFixed(2)} across is in the works at ${o.z}`);
        }
        for (const l of (r.rl as unknown as { _live: Array<{ spec: RoadParty; z: number }> })._live) if ((l.z - GATE) * l.spec.dir > 24) through.add(l.spec.id);
      }
      expect(met, r.tag).toBeGreaterThan(20); expect(through.size, `${r.tag}: they get through`).toBeGreaterThan(3);
      r.rl.dispose();
    }
  });
  it('dead cars stand on the road or its shoulder, clear of the drive', () => {
    for (const r of rigs(['ozarks'])) {
      Object.assign(r.g.disaster, { kind: 'solar_flare', phase: 'collapse', hitAt: 0 });
      Object.assign(r.g.disaster.tracks, { fuel: 0, law: 0, grid: 0, deliveries: 0 });
      r.g.clock.t = 20; r.step();
      const cars = r.rl.stalledAt();
      expect(cars.length, r.tag).toBeGreaterThan(3);
      for (const p of cars) { expect(offPavement(r.c, p.x, p.z), r.tag).toBeLessThan(0.3); expect(Math.hypot(p.x - r.c.x(GATE), p.z - GATE), r.tag).toBeGreaterThan(3); }
      r.rl.dispose();
    }
  });
});

const enc = (kind: string, size: number): Encounter => ({ id: `t_${kind}`, kind, size, armed: true, day: 3, title: '', dossier: [], strength: 1, wants: {}, stances: [] } as unknown as Encounter);

describe('people with business at the gate', () => {
  it('come up the road by an end that is open, stay on it, and arrive; and leave the way they can', { timeout: LONG_TEST_MS }, () => {
    for (const r of rigs()) for (const [kind, size] of [['gang', 9], ['militia', 6], ['trader', 1], ['refugees', 12], ['arrival', 3]] as const) {
      const e = enc(kind, size), g = r.g, dead = r.c.end?.kind === 'dead' ? r.c.end.dir : 0, tag = `${r.tag} ${kind}`;
      g.gate.pending = null; g.gate.incoming = { e, at: 3.5, from: 3.5 - LEAD } as never;
      let first: [number, number] | null = null, dist = Infinity;
      for (let i = 0; i <= 100; i++) {
        g.clock.t = 3.5 - LEAD * (1 - i / 100); r.rl.freeze(true); r.step(0.01); check(r, `${kind} ${i}%`);
        const lead = (r.rl as unknown as { _incoming: { z: number } })._incoming, p = roadAt(r.c, lead.z), d = Math.abs(lead.z - GATE);
        expect(d, `${tag}: nearer every step`).toBeLessThanOrEqual(dist + 1e-9); dist = d;
        first ??= p;
      }
      expect(dist, `${tag} at the gate`).toBeLessThan(0.01);
      expect(Math.hypot(first![0] - r.c.x(GATE), first![1] - GATE), tag).toBeGreaterThan(80);
      if (dead) expect(Math.sign(first![1] - GATE), `${tag}: by the open end`).toBe(-dead);
      if (kind !== 'trader' && kind !== 'arrival' && kind !== 'refugees') continue;
      // at the gate, then turned away: they go, on the road, and not into the dead end
      g.gate.incoming = null as never; g.gate.pending = e; r.step(0.01); check(r, `${kind} waiting`);
      g.gate.pending = null; r.rl.freeze(false); r.step(0.01);
      const live = (r.rl as unknown as { _live: Array<{ spec: RoadParty; z: number }> })._live, me = (): { spec: RoadParty; z: number } | undefined => live.find(l => l.spec.id.endsWith(':leave'));
      expect(me(), `${tag} leaves`).toBeTruthy();
      if (dead) expect(me()!.spec.dir, `${tag} leaves by the open end`).toBe(-dead);
      for (let i = 0; i < 60; i++) { r.step(0.5); check(r, `${kind} leaving`); }
      live.length = 0;
    }
  });
  it('the sim sends the same people past, and gives the same lead time, whichever way the road lies (a dead end is as busy: docs/BACKLOG.md)', () => {
    const day = (road: RoadLay | undefined): string => {
      const g = rig('ozarks', road).g;
      Object.assign(g.disaster, { kind: 'lawless', phase: 'collapse', hitAt: 1 });
      return JSON.stringify([...Array(12).keys()].map(d => passesOfDay(g, 5 + d)).concat([leadMinutes(enc('refugees', 9), g.seed)] as never));
    };
    const old = day(undefined);
    expect(JSON.parse(old).flat().length).toBeGreaterThan(5);
    for (const road of ROADS.slice(1)) expect(day(road), road).toBe(old);
  });
  it('a party turned back at the roadblock goes home in its own lane', () => {
    for (const r of rigs(['ozarks'])) {
      const dir = r.c.end?.kind === 'dead' ? r.c.end.dir : 1, base = partyForEncounter(enc('trader', 1), 1);
      const party = { ...base, id: 'p1', dir, members: base.members.map(m => ({ ...m, lat: -dir * LANE })) } as RoadParty;
      r.g.road = { ...freshRoad(), day: 9e9, passes: [{ id: 'p1', at: 5, party, done: true, fate: 'turned' }] } as never;
      r.rl.freeze(true);
      for (const [t, way] of [[5 - LEAD * 0.2, dir], [5 + LEAD * 0.2, -dir]] as const) {
        r.g.clock.t = t; r.step(0.01); check(r, 'turned back');
        const cars = r.rl.drawnNow().filter(d => d.kind === 'flatbed');
        expect(cars.length, r.tag).toBe(1);
        const [cx, cz] = [r.c.x(cars[0].z), cars[0].z];
        expect(Math.sign(cars[0].z - GATE), `${r.tag}: on the side it came from`).toBe(-dir);
        expect(Math.sign(cars[0].x - cx), `${r.tag}: keeps right heading ${way} at ${cz.toFixed(0)}`).toBe(-way);
      }
      r.rl.dispose();
    }
  });
});

describe('the delivery truck', () => {
  const drive = (c: CountyRoad): Array<[number, number]> => [[c.x(GATE) - 0.1, GATE], [64, GATE], [55, GATE + 2], [44, GATE + 4]];
  const truckOn = (c: CountyRoad): DeliveryTruck => new DeliveryTruck(new THREE.Scene(), drive(c), flat, c.x, () => null, { at: z => roadAt(c, z), dead: c.end?.kind === 'dead' ? c.end.dir : 0 });
  it('comes by an open end, keeps to the road and the drive, unloads and goes', () => {
    REGIONS.forEach((region, i) => ROADS.forEach((road, k) => {
      const c = countyRoad(region, SEED, { facing: FACINGS[(i + k) % 4], ...(road ? { road } : {}) }), t = truckOn(c), tag = `${region} ${road ?? 'straight'}`, way = drive(c);
      const dead = c.end?.kind === 'dead' ? c.end.dir : 0;
      t.enqueue([{ material: 'lumber', qty: 2 }] as never);
      let there = false, first: [number, number] | null = null, last: [number, number] = [0, 0], frames = 0;
      do {
        t.update(0.1, 1); frames++;
        const p = t.at; if (!p) continue;
        first ??= p; last = p;
        if (Math.hypot(p[0] - way[3][0], p[1] - way[3][1]) < 0.4) there = true;
        const onDrive = Math.min(...way.slice(1).map((b, j) => { const a = way[j], dx = b[0] - a[0], dz = b[1] - a[1], q = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(p[0] - a[0] - dx * q, p[1] - a[1] - dz * q); }));
        if (Math.min(onDrive, offPavement(c, p[0], p[1])) > 0.02) expect.fail(`${tag}: the truck is off the road at (${p[0].toFixed(1)}, ${p[1].toFixed(1)})`);
      } while (t.busy && frames < 4000);
      expect(there, `${tag} reaches the yard`).toBe(true); expect(t.busy, `${tag} gone`).toBe(false);
      for (const p of [first!, last]) { expect(Math.hypot(p[0] - way[0][0], p[1] - way[0][1]), tag).toBeGreaterThan(100); if (dead) expect(Math.sign(p[1] - GATE), `${tag}: the open end`).toBe(-dead); }
    }));
  });
  it('goes round a closed lane, both ways on a dead-end road', () => {
    for (const road of ROADS) {
      const c = countyRoad('ozarks', SEED, { facing: 'E', ...(road ? { road } : {}) }), t = truckOn(c), works = [{ z: GATE - 14, half: 1 }, { z: GATE + 14, half: 1 }];
      t.setWorks(works); let near = 0;
      for (const way of t.ways()) for (const [x, z] of way) for (const o of works) if (Math.abs(z - o.z) < o.half + 0.6) { near++; expect((x - c.x(z)) * Math.cos(Math.atan(c.x(z + 0.5) - c.x(z - 0.5))) + 0.2, `${road} at ${z.toFixed(1)}`).toBeLessThan(0.05); }
      expect(near, road).toBeGreaterThan(2);
    }
  });
  it('holds for a deer on a dead-end road, whichever way it is heading', () => {
    for (const road of ['deadL', 'deadR'] as const) {
      const c = countyRoad('ozarks', SEED, { road }), t = truckOn(c), dir = c.end!.dir;
      t.enqueue([{ material: 'lumber', qty: 2 }] as never);
      for (let i = 0; i < 40; i++) t.update(0.1, 1);
      const deer = t.at![1] + dir * 6;
      t.setCrossers([{ z: deer }]);
      for (let i = 0; i < 100; i++) t.update(0.1, 1);
      expect(dir * (deer - t.at![1]), `${road}: stopped short`).toBeGreaterThan(0.5); expect(dir * (deer - t.at![1])).toBeLessThan(3);
      t.setCrossers([]); for (let i = 0; i < 30; i++) t.update(0.1, 1);
      expect(dir * (t.at![1] - deer)).toBeGreaterThan(1);
    }
  });
});

describe('the crossroads of a corner lot with a second gate', () => {
  const pair = (region: RegionId, road: 'cornerL' | 'cornerR'): Rig & { side: RoadTraffic; both(dt: number): void; cr: NonNullable<ReturnType<typeof cornerCrossroads>> } => {
    const r = rig(region, road), cr = cornerCrossroads(r.c)!, side = new RoadTraffic(new THREE.Scene(), cr.road, flat, { world: cr.world, turn: cr.turn, share: 1, slots: 700_000 });
    side.setQuality('high'); side.setGate(cr.turned(35, 0)[1]); side.meet(r.rl); r.rl.meet(side); busy(r.g);
    return { ...r, side, cr, both: dt => { side.update(dt, r.g, 1, { x: 60, z: road === 'cornerL' ? 0 : 67 }, 0); r.rl.update(dt, r.g, 1, { x: 60, z: road === 'cornerL' ? 0 : 67 }, 0); } };
  };
  it('the side road\'s traffic keeps to the pavement round the corner, and no two vehicles meet in it', { timeout: LONG_TEST_MS }, () => {
    for (const region of ['plains', 'ozarks'] as RegionId[]) for (const road of ['cornerL', 'cornerR'] as const) {
      const r = pair(region, road);
      let seen = 0, met = 0;
      const J = r.cr.world(r.cr.road.x(r.cr.road.end!.z), r.cr.road.end!.z);
      for (let i = 0; i < 6000; i++) {
        // (busier than life: a car each way on each road every few seconds)
        if (i % 70 === 0) { const d = i % 140 ? 1 : -1; r.rl.qaDrive(i % 210 ? 'sedan' : 'semi', GATE - d * 60, d, 1.6 + (i % 3) * 0.7); r.side.qaDrive(i % 350 ? 'pickup' : 'semi', r.cr.road.end!.z - d * 60, d, 1.5 + (i % 4) * 0.5); }
        r.both(0.1);
        const side = r.side.drawnNow().filter(d => !afoot(d.kind)), all = [...side, ...r.rl.drawnNow().filter(d => !afoot(d.kind))];
        seen += side.length;
        for (const d of side) {
          const half = LENGTH[d.kind as MemberKind] / 2, off = Math.max(...[-1, 0, 1].map(k => offPavement(r.cr.road, ...r.cr.turned(d.x + Math.sin(d.yaw) * half * k, d.z + Math.cos(d.yaw) * half * k))));
          if (off > (d.kind === 'semi' || d.kind === 'bus' ? 0.45 : 0.06)) expect.fail(`${region} ${road}: ${d.kind} at (${d.x.toFixed(1)}, ${d.z.toFixed(1)}) is ${off.toFixed(2)} off the road`);
        }
        const near = all.filter(d => Math.hypot(d.x - J[0], d.z - J[1]) < 12);
        near.forEach((a, m) => { for (const b of near.slice(m + 1)) if (overlap(a, b)) { met++; if (met < 5) console.log(`${region} ${road} step ${i}: ${JSON.stringify([side.includes(a), a, side.includes(b), b])}`); } });
      }
      expect(seen, `${region} ${road}`).toBeGreaterThan(500); expect(met, `${region} ${road}: vehicles in each other`).toBe(0);
      r.side.dispose(); r.rl.dispose();
    }
  });
  it('is there on a corner lot only', () => {
    for (const road of ROADS) expect(!!cornerCrossroads(countyRoad('plains', SEED, { facing: 'E', ...(road ? { road } : {}) })), road ?? 'straight').toBe(road === 'cornerL' || road === 'cornerR');
  });
});
