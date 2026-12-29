import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planBattle, type BattleOptions } from './battle';
import { gateScene } from './siege';
import { parcelFor, roadPlanOf } from './roadState';
import { pickCamp } from '../game/parcel/campSpot';
import { countyRoad, pastRoadEnd } from '../game/region/countyRoad';
import { pinSeed } from './lotSeed';
import { planRun, type Pt } from './perimeter';
import { autoRoadGates, crossings } from './roadGate';
import { sideDriveOf } from './sideRoad';
import { distToLine } from '../game/region/access';
import { secondGateOptions, suggestedSide, surveyRound } from './secondGate';
import { approachesOf, pickApproach, raidRoad, roadBearing, startRd, wayIn, type Approach } from './roadSide';
import { LONG_TEST_MS } from '../testTime';
import type { RoadLay, SiteLayout } from './layout';
import type { RegionId } from './regions';
import type { Facing } from './compass';

const ROADS: Array<RoadLay | undefined> = [undefined, 'bendL', 'bendR', 'cornerL', 'cornerR', 'across', 'teeL', 'teeR', 'deadL', 'deadR'];
const FACES: Facing[] = ['E', 'S', 'W', 'N'];
const LANDS: RegionId[] = ['mountain_west', 'plains', 'ozarks', 'upper_midwest', 'pnw', 'hill_country', 'new_england'];
const deg = (r: number) => Math.abs(Math.atan2(Math.sin(r), Math.cos(r))) * 180 / Math.PI;

/** A farmhouse at the camp of this lay, a family with rifles, a while after the collapse. */
function lot(layout: SiteLayout, seed = 7, region?: RegionId): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: 'standard' });
  g.site.layout = layout; if (region) g.site.region = region;
  const c = pickCamp(parcelFor(g.site, g.seed), g.site.home);
  g.structures.push({ id: 'house', kind: 'farmhouse', x: c.x, z: c.z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
  g.clock.t = Math.floor(g.disaster.hitAt + 60) + 0.5;
  for (const [i, p] of g.people.entries()) if (!p.kid) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
  g.armory.ammo['556'] = 1500;
  return g;
}
const houseOf = (g: GameState) => g.structures.find(s => s.id === 'house')!;
const driveOf = (g: GameState): Pt[] => roadPlanOf(g).pts.map(p => [p.x, p.z]);
/** A square wall round the house with a gate where the drive comes through it. */
function ring(g: GameState, half: number) {
  const h = houseOf(g), b = g.site.home, x0 = Math.max(b.x0, h.x - half), x1 = Math.min(b.x1, h.x + half), z0 = Math.max(b.z0, h.z - half), z1 = Math.min(b.z1, h.z + half);
  const pts: Pt[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], r = planRun(g, 'concrete_wall', pts, autoRoadGates('concrete_wall', pts, [], driveOf(g)).gates);
  r.done = r.hours; r.supplied = true; r.finishedAt = 0;
  return r;
}
/** The gate the drive comes to first (a winding drive can cross a yard wall more than once). */
function driveGate(g: GameState, run: ReturnType<typeof ring>): Pt {
  const c = wayIn(approachesOf(g)[0], houseOf(g), [run]).cross!;
  const at = (d: number): Pt => { let left = d; for (let i = 1; i < run.pts.length; i++) { const [ax, az] = run.pts[i - 1], [bx, bz] = run.pts[i], l = Math.hypot(bx - ax, bz - az); if (left <= l) return [ax + (bx - ax) * left / l, az + (bz - az) * left / l]; left -= l; } return [run.pts[0][0], run.pts[0][1]]; };
  return run.gates.map(x => at(x.at)).sort((a, b) => Math.hypot(a[0] - c.x, a[1] - c.z) - Math.hypot(b[0] - c.x, b[1] - c.z))[0];
}
const CREW: BattleOptions = { kind: 'gang', temper: 'hard', organized: true };
const meanStart = (b: ReturnType<typeof planBattle>) => { const r = b.units.filter(u => u.side === 'raider'); return { x: r.reduce((a, u) => a + u.x, 0) / r.length, z: r.reduce((a, u) => a + u.z, 0) / r.length }; };

describe('where the road side is', () => {
  it('a raid by road starts at the drive, on every facing and every shape of road', { timeout: LONG_TEST_MS }, () => {
    const bad: string[] = [];
    let k = 0;
    for (const facing of FACES) for (const road of ROADS) {
      const g = lot({ facing, ...(road ? { road } : {}) }, 7 + k, LANDS[k % LANDS.length]), h = houseOf(g), a = approachesOf(g)[0], mouth = driveOf(g)[0]; k++;
      const b = planBattle(g, 6, 11, { ...CREW, terrain: false }), m = meanStart(b);
      const off = deg(Math.atan2(m.z - h.z, m.x - h.x) - Math.atan2(mouth[1] - h.z, mouth[0] - h.x));
      if (off > 40) bad.push(`${facing} ${road ?? 'straight'}: ${off.toFixed(0)} degrees from the drive`);
      for (const u of b.units) if (u.side === 'raider' && distToLine(a.path, u.x, u.z) > 1.6) bad.push(`${facing} ${road ?? 'straight'}: ${u.id} starts ${distToLine(a.path, u.x, u.z).toFixed(1)} u off the road`);
    }
    expect(bad).toEqual([]);
  });
  it('the gate on the drive is the wall they meet, in the yard wall and on the property line', { timeout: LONG_TEST_MS }, () => {
    const bad: string[] = [];
    for (const facing of ['E', 'S', 'W'] as Facing[]) for (const road of [undefined, 'cornerL', 'deadR'] as Array<RoadLay | undefined>) for (const half of [11, 60]) {
      const g = lot({ facing, ...(road ? { road } : {}) }), run = ring(g, half), name = `${facing} ${road ?? 'straight'} ${half}`, b = planBattle(g, 8, 21, { ...CREW, terrain: false, means: { truck: true, satchels: 0 } });
      const gate = driveGate(g, run), ram = b.events.find(e => e.kind === 'ram');
      if (!ram || !('x' in ram)) { bad.push(`${name}: no truck at the wall`); continue; }
      if (Math.hypot(ram.x - gate[0], ram.z - gate[1]) > 0.5) bad.push(`${name}: the truck goes for a wall ${Math.hypot(ram.x - gate[0], ram.z - gate[1]).toFixed(1)} u from the gate`);
      // the driver is on foot at the gate from then on: he does not turn up on the road again until he runs
      if (ram.kind === 'ram' && ram.driver) {
        const h = houseOf(g), far = Math.hypot(gate[0] - h.x, gate[1] - h.z) + 6, gone = b.events.find(e => e.kind === 'flee' && e.unit === ram.driver)?.t ?? Infinity;
        for (const e of b.events) if (e.kind === 'move' && e.unit === ram.driver && e.t > ram.secs && e.t < gone && Math.hypot(e.x - h.x, e.z - h.z) > far) { bad.push(`${name}: the driver is back on the road at ${e.t} s`); break; }
      }
      // and nobody walks through the wall to get there: until it opens the crew is outside it
      const open = Math.min(...b.events.filter(e => e.kind === 'breach' || e.kind === 'gap').map(e => e.t), Infinity), xs = run.pts.map(p => p[0]), zs = run.pts.map(p => p[1]);
      for (const e of b.events) if (e.kind === 'move' && e.t < open && e.unit.startsWith('r') && e.x > Math.min(...xs) + 1.6 && e.x < Math.max(...xs) - 1.6 && e.z > Math.min(...zs) + 1.6 && e.z < Math.max(...zs) - 1.6) { bad.push(`${name}: ${e.unit} is inside the wall at ${e.t} s`); break; }
    }
    expect(bad).toEqual([]);
  });
  it('they come down the open end of a dead-end road', () => {
    for (const road of ['deadL', 'deadR'] as RoadLay[]) {
      const g = lot({ facing: 'E', road }), county = countyRoad(g.site.region, pinSeed(g.site, g.seed), g.site.layout);
      expect(county.end?.kind).toBe('dead');
      for (const [, z] of approachesOf(g)[0].path) expect(pastRoadEnd(county, z)).toBe(false);
    }
  });
  it('scouts who were not seen and a feint still send them elsewhere on purpose', { timeout: LONG_TEST_MS }, () => {
    const g = lot({ facing: 'S' }), run = ring(g, 11), h = houseOf(g), way = wayIn(approachesOf(g)[0], h, g.perimeter);
    expect(run.gates.length).toBeGreaterThan(0);
    let round = 0;
    const weak = planRun(g, 'chain_link', [[h.x - 14, h.z - 6], [h.x - 14, h.z + 6]]); weak.done = weak.hours; weak.finishedAt = 0;
    for (let k = 0; k < 6; k++) { const b = planBattle(g, 8, 31 + k, { ...CREW, terrain: false, opener: { kind: 'scouts', spotted: false } }), m = meanStart(b); if (deg(Math.atan2(m.z - h.z, m.x - h.x) - way.ang) > 60) round++; }
    expect(round).toBe(6);
    const f = planBattle(g, 10, 5, { ...CREW, terrain: false, opener: { kind: 'diversion', decoy: { share: 0.3, delay: 16, until: 30 } } });
    const d = f.events.find(e => e.kind === 'diversion');
    expect(d && 'from' in d && deg(Math.atan2(d.from.z - h.z, d.from.x - h.x) - way.ang)).toBeGreaterThan(60);
  });
  it('a talk at the gate is at the gate', () => {
    const g = lot({ facing: 'W' }), run = ring(g, 11), gate = driveGate(g, run), b = gateScene(g, { id: 'e', kind: 'gang', size: 4 }, 'flag_pay' as never, 'good', 3);
    const to = b.events.filter(e => e.kind === 'move' && e.unit === 'r0').map(e => (e.kind === 'move' ? Math.hypot(e.x - gate[0], e.z - gate[1]) : 99));
    expect(Math.min(...to)).toBeLessThan(2.2);
  });
});

describe('the second gate', () => {
  /** The corner lot with a second gate of this age (0: standing). */
  const corner = (road: RoadLay, seed: number, due: number | null | undefined): GameState => {
    const g = lot({ facing: 'E', road }, seed, 'upper_midwest'); g.site.improvements.drive = true;
    const o = secondGateOptions(g), k = suggestedSide(o);
    if (k < 0) throw new Error('no second gate here');
    if (due !== undefined) g.site.entrance2 = { x: o[k].x, avoid: surveyRound(g), due };
    return g;
  };
  it('a place without a standing one is untouched: one way in, the same fight to the last event', { timeout: LONG_TEST_MS }, () => {
    for (const road of ['cornerL', 'cornerR'] as RoadLay[]) {
      const bare = corner(road, 7, undefined), going = corner(road, 7, 9999);
      ring(bare, 11); ring(going, 11);
      expect(approachesOf(bare)).toHaveLength(1); expect(approachesOf(going)).toEqual(approachesOf(bare));
      for (let k = 0; k < 4; k++) {
        const plain = JSON.stringify(planBattle(structuredClone(bare), 7, 40 + k, CREW));
        expect(JSON.stringify(planBattle(structuredClone(bare), 7, 40 + k, { ...CREW, raid: 'e12' }))).toBe(plain);   // (no draw is spent, whoever asks)
        expect(JSON.stringify(planBattle(structuredClone(going), 7, 40 + k, { ...CREW, raid: 'e12' }))).toBe(plain);
      }
    }
  });
  it('with one, crews come by both roads, more by the weaker gate, and the road, the talk and the fight agree', { timeout: LONG_TEST_MS }, () => {
    for (const road of ['cornerL', 'cornerR'] as RoadLay[]) {
      const g = corner(road, 7, null), h = houseOf(g), [front, side] = approachesOf(g), dir = road === 'cornerL' ? -1 : 1;
      expect(front.id).toBe('drive'); expect(side.id).toBe('side'); expect(front.weight + side.weight).toBeCloseTo(1, 9);
      expect(side.gate[1]).toBeCloseTo(dir < 0 ? g.site.home.z0 : g.site.home.z1, 0);
      const seen = { drive: 0, side: 0 };
      for (let k = 0; k < 40; k++) {
        const id = `e${k}`, a = raidRoad(g, id); seen[a.id]++;
        if (k > 9) continue;
        const b = planBattle(g, 6, 70 + k, { ...CREW, terrain: false, raid: id }), m = meanStart(b);
        expect(distToLine(a.path, m.x, m.z), `${road} ${id} by the ${a.id}`).toBeLessThan(1.6);
        const talk = gateScene(g, { id, kind: 'gang', size: 4 }, 'flag_pay' as never, 'good', 3).units.filter(u => u.side === 'raider');
        for (const u of talk) expect(distToLine(a.path, u.x, u.z), `${road} ${id} talk`).toBeLessThan(3.2);
      }
      expect(Math.min(seen.drive, seen.side)).toBeGreaterThan(4);
      // a wall with a tower at the front gate sends more of them round to the side one
      const wx = g.site.home.x1 - 1.5, run = planRun(g, 'concrete_wall', [[wx, g.site.home.z0], [wx, g.site.home.z1]], autoRoadGates('concrete_wall', [[wx, g.site.home.z0], [wx, g.site.home.z1]], [], driveOf(g)).gates);
      run.done = run.hours; run.finishedAt = 0;
      g.structures.push({ id: 'tw', kind: 'watchtower_wood', x: front.gate[0] - 3, z: front.gate[1] - 2, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 });
      expect(approachesOf(g)[1].weight).toBeGreaterThan(side.weight + 0.1);
      expect(h).toBeTruthy();
    }
  });
});

describe('the way in', () => {
  const a: Approach = { id: 'drive', weight: 1, path: [[30, 20], [30, 0], [2, 0]], gate: [26, 0], gateRd: 24, mouthRd: 28 };
  it('takes the wall across the drive, else the last stretch near the house', () => {
    const open = wayIn(a, { x: 0, z: 0 }, []);
    expect(open.cross).toBeNull(); expect(open.ang).toBeCloseTo(0, 5); expect(open.leaveRd).toBeGreaterThan(4);
    const g = newGame(1), r = planRun(g, 'concrete_wall', [[10, -10], [10, 10]]); r.done = r.hours; r.finishedAt = 0;
    const w = wayIn(a, { x: 0, z: 0 }, [r]);
    expect(w.cross).toMatchObject({ x: 10, z: 0, dist: 10, rd: 8 }); expect(w.leaveRd).toBe(14);
    expect(startRd(w, { x: 0, z: 0 }, 32, 22)).toBeGreaterThanOrEqual(30 - 1e-9);   // on the road, not halfway up the drive
    expect(crossings(r.pts, a.path)).toHaveLength(1);
  });
  it('draws an approach by weight, and reads the road side from the gate', () => {
    const b = { ...a, id: 'side' as const, weight: 3 };
    expect(pickApproach([a, b], 0.1).id).toBe('drive'); expect(pickApproach([a, b], 0.3).id).toBe('side'); expect(pickApproach([a, b], 1).id).toBe('side');
    const g = lot({ facing: 'S' }), h = houseOf(g);
    expect(approachesOf(g)).toHaveLength(1);
    expect(deg(roadBearing(g, [h.x, h.z]))).toBeLessThan(60);   // the front, +x, whatever the compass says
  });
  it('a house far off the drive is come at over open ground, square on to the wall that faces the road and not at its corner', () => {
    const g = lot({ facing: 'E' }), h = houseOf(g); h.x = 0; h.z = 0;   // (sixty units off its own drive, no gate to make for)
    const pts: Pt[] = [[-15, -15], [15, -15], [15, 15], [-15, 15], [-15, -15]], r = planRun(g, 'stone_wall', pts); r.done = r.hours; r.finishedAt = 0;
    const bare = wayIn(approachesOf(g)[0], h, []), w = wayIn(approachesOf(g)[0], h, [r]);
    expect(bare.far && w.far).toBe(true);
    const off = Math.min(...[0, 90, 180, 270].map(k => deg(w.ang - k * Math.PI / 180)));
    expect(off).toBeLessThan(0.01); expect(deg(w.ang - bare.ang)).toBeLessThanOrEqual(45.01);
  });
  it('a corner lot on the Plains with a drive in long bends: both drives bend, and a crew comes in by the bends of whichever it takes', { timeout: LONG_TEST_MS }, () => {
    const square = (pts: readonly Pt[]) => { let n = 0; for (let i = 3; i < pts.length - 3; i++) { const a = pts[i - 3], b = pts[i], c = pts[i + 3], t = deg(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); if (t > 60 && Math.hypot(c[0] - a[0], c[1] - a[1]) < 2.4) n++; } return n; };
    for (const road of ['cornerL', 'cornerR'] as const) {
      const g = lot({ facing: 'E', road, drive: 'easy' }, 7, 'plains'); g.site.improvements.drive = true;
      const o = secondGateOptions(g), k = suggestedSide(o); expect(k).toBeGreaterThanOrEqual(0);
      g.site.entrance2 = { x: o[k].x, avoid: surveyRound(g), due: null }; ring(g, 15);
      const l = approachesOf(g), h = houseOf(g); expect(l.map(a => a.id)).toEqual(['drive', 'side']);
      expect(square(driveOf(g))).toBe(0); expect(square(sideDriveOf(g)!)).toBe(0);
      for (const want of ['drive', 'side']) {
        let i = 0; while (raidRoad(g, `e${i}`).id !== want) i++;
        const a = raidRoad(g, `e${i}`), w = wayIn(a, h, g.perimeter), b = planBattle(g, 8, 5, { ...CREW, raid: `e${i}` });
        expect(w.far).toBe(false); expect(w.cross).not.toBeNull();
        // every raider sets out on the road or the drive, not over the field
        for (const u of b.units.filter(q => q.side === 'raider')) expect(distToLine(a.path, u.x, u.z), `${road} ${want} ${u.id}`).toBeLessThan(2);
      }
    }
  });
});
