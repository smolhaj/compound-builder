import { LONG_TEST_MS } from '../../testTime';
import { describe, expect, it } from 'vitest';
import { SEALED_ORDER, Director, MAX_SURFACE_COVER, MAX_WALL_COVER, wallCover, STANDOFF, auditPose, bestEye, surfaceCover, brushCover, MAX_BRUSH_COVER, figurePx, minSubjectPx, lensProblem, poseAt, shotProblems, trunkInLine, type Actor, type Box, type Shot } from './director';
import { carBoxes, eyeOutOfTrees, obstaclesOf, treeBoxes, domeShotGround, domeWallBoxes, vestibuleBoxes, SKIRT_H, YARD_ROOF } from './cameraObstacles';
import { VEHICLE_SIZE } from '../props/vehicleGeometry';
import { YARD_H, yardGeometry, yardWallHeight } from '../../sim/dome/plantYard';
import { blockedBetween, inFrame, nearBox } from './director';
import { place } from '../../sim/raidTestKit';
import { domesOf } from '../../sim/dome/standing';
import { lightLabel } from './lightLabel';
import { planSiege, sceneCaption, segments, type SceneKind } from '../../sim/siege';
import type { EncounterKind } from '../../sim/encounters';
import { newGame } from '../../sim/state';
import { mulberry32 } from '../../sim/rng';
import type { BattleEvent } from '../../sim/battleTypes';

const ground = () => 0;
const house = { x: 0, y: 0, z: 0 };
/** A cabin 3 x 2 units at the origin (roof 1.3), a tower at the north-east corner and a palisade square 9 out. */
const boxes = (): Box[] => {
  const out: Box[] = [
    { x0: -1.5, x1: 1.5, z0: -1, z1: 1, h: 1.3, kind: 'building' },
    { x0: 7.5, x1: 8.5, z0: 7.5, z1: 8.5, h: 1.25, kind: 'building' },
    { x0: -4, x1: -2.5, z0: -4, z1: -2.8, h: 1.1, kind: 'building' },
  ];
  for (let i = -9; i < 9; i += 0.8) {
    out.push({ x0: i, x1: i + 0.9, z0: 8.9, z1: 9.1, h: 0.5, kind: 'wall' }, { x0: i, x1: i + 0.9, z0: -9.1, z1: -8.9, h: 0.5, kind: 'wall' });
    out.push({ x0: 8.9, x1: 9.1, z0: i, z1: i + 0.9, h: 0.5, kind: 'wall' }, { x0: -9.1, x1: -8.9, z0: i, z1: i + 0.9, h: 0.5, kind: 'wall' });
  }
  return out;
};

const cast = (r: () => number): Actor[] => {
  const a: Actor[] = [];
  // defenders: at the cabin walls (even hard against them), on the tower, along the palisade, in the yard
  const posts: Array<[number, number, number, string]> = [[-1.7, 0.2, 0, 'open'], [0, 1.15, 0, 'open'], [1.6, -0.9, 0, 'open'], [8, 0.9, 8, 'tower'], [3, 0, 8.6, 'wall'], [-5, 0, 8.6, 'wall'], [2, 0, 3, 'open'], [-3.4, 0, -3.4, 'open']];
  posts.forEach(([x, y, z, post], i) => a.push({ id: `h${i}`, side: 'home', post, x: x + (r() - 0.5) * 0.4, y, z: z + (r() - 0.5) * 0.4, dead: false, gone: false }));
  for (let i = 0; i < 6; i++) a.push({ id: i ? `r${i}` : 'r0', side: 'raider', x: -6 + r() * 12, y: 0, z: 13 + r() * 8, dead: false, gone: false });
  // a few raiders at the wall, one by the cabin's back
  a.push({ id: 'rw', side: 'raider', x: 2, y: 0, z: 9.8, dead: false, gone: false }, { id: 'rb', side: 'raider', x: 0.3, y: 0, z: -1.4, dead: false, gone: false });
  return a;
};

const events = (r: () => number, a: Actor[]): BattleEvent[] => {
  const e: BattleEvent[] = [];
  const pick = () => a[Math.floor(r() * a.length)].id;
  const k = r();
  if (k < 0.15) e.push({ t: 0, kind: 'wound', unit: pick(), sev: 40 } as BattleEvent);
  else if (k < 0.22) e.push({ t: 0, kind: 'death', unit: pick() } as BattleEvent);
  else if (k < 0.3) e.push({ t: 0, kind: 'breach' } as BattleEvent);
  else if (k < 0.4) e.push({ t: 0, kind: 'say', text: 'x', who: pick() } as BattleEvent);
  else if (k < 0.43) e.push({ t: 0, kind: 'alarm', what: 'dog' } as BattleEvent);
  return e;
};

/** Every distinct shot the director cuts to over a staged fight, with the actors as they were at the cut. */
type Cut = { s: Shot; actors: Actor[]; fb: number };
/** The staged fight for a seed on an obstacle set, run once per (set, seed): the tests below only read the cuts, and several walk the same seeds over the same boxes. */
const cutMemo = new WeakMap<Box[], Map<number, Cut[]>>();
function cuts(seed: number, obstacles: Box[]): Cut[] {
  let m = cutMemo.get(obstacles); if (!m) { m = new Map(); cutMemo.set(obstacles, m); }
  let v = m.get(seed); if (!v) { v = runCuts(seed, obstacles); m.set(seed, v); }
  return v;
}
function runCuts(seed: number, obstacles: Box[]): Cut[] {
  const r = mulberry32(seed * 7 + 1);
  const d = new Director(seed);
  d.setObstacles(obstacles);
  const out: Array<{ s: Shot; actors: Actor[]; fb: number }> = [];
  let actors = cast(r), last: Shot | null = null;
  for (let t = 0; t < 90; t += 0.25) {
    // everyone shuffles about, some fall
    actors = actors.map(a => (a.post === 'tower' || a.post === 'wall' ? a : { ...a, x: a.x + (r() - 0.5) * 0.3, z: a.z + (r() - 0.5) * 0.3 }));
    if (r() < 0.01) actors[Math.floor(r() * actors.length)].dead = true;
    const s = d.update(t, actors, events(r, actors), house, ground);
    if (s !== last) { out.push({ s: structuredClone(s), actors: actors.map(a => ({ ...a })), fb: d.fallbacks }); last = s; }
  }
  return out;
}

describe('every raid-cutscene shot frames its subject and stays out of the geometry', () => {
  const bx = boxes();
  const ctxOf = (actors: Actor[]) => ({ boxes: bx, ground, actors: new Map(actors.map(a => [a.id, a])) });

  it('passes its own check, and an independent audit, over 24 staged fights', { timeout: LONG_TEST_MS }, () => {
    let total = 0;
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      for (const { s, actors, fb } of cuts(seed, bx)) {
        total++; kinds.add(s.kind);
        expect(shotProblems(s, ctxOf(actors)), `seed ${seed} ${s.kind}`).toEqual([]);
        expect(fb, `seed ${seed}: a cut had no clean candidate`).toBe(0);
        // measured on its own: at the cut, mid-hold and at the end of the drift
        for (const t of [0, s.hold / 2, s.hold]) {
          const p = poseAt(s, s.since + t);
          const au = auditPose(p.eye, p.look, p.fov, bx, actors, ground);
          expect(au.inside, `seed ${seed} ${s.kind} t=${t} inside`).toBeNull();
          if (au.aboveGround < 1.3) expect(au.nearest, `seed ${seed} ${s.kind} t=${t} hugging a ${au.nearest}`).toBeGreaterThanOrEqual(0.25);
          expect(au.ahead, `seed ${seed} ${s.kind} t=${t} dead ahead`).toBeGreaterThanOrEqual(0.6);
          expect(au.cover, `seed ${seed} ${s.kind} t=${t}: one surface covers ${Math.round(au.cover * 100)}% of the picture`).toBeLessThanOrEqual(MAX_SURFACE_COVER);
          if (t === 0) expect(au.wall, `seed ${seed} ${s.kind}: a wall covers ${Math.round(au.wall * 100)}% of the picture at the cut`).toBeLessThanOrEqual(MAX_WALL_COVER);
          if (t === 0 && au.live > 0 && s.subjects?.length) expect(au.visible, `seed ${seed} ${s.kind} shows no one`).toBeGreaterThan(0);
        }
      }
    }
    expect(total).toBeGreaterThan(150);
    for (const k of ['wall', 'raiders', 'house', 'wide', 'close']) expect(kinds.has(k), k).toBe(true);
  });   // heavy: multi-seed sim, about 10 to 20 s alone, so it needs headroom when the suite runs in parallel

  it('keeps the minimum standoff for its type', { timeout: LONG_TEST_MS }, () => {
    for (let seed = 1; seed <= 25; seed++) for (const { s, actors } of cuts(seed, bx)) {
      for (const id of s.subjects ?? []) {
        const a = actors.find(x => x.id === id); if (!a || a.dead) continue;
        expect(Math.hypot(a.x - s.eye.x, a.z - s.eye.z), `${s.kind} on ${id}`).toBeGreaterThanOrEqual(STANDOFF[s.kind] - 1e-6);
      }
    }
  });   // heavy: multi-seed sim, about 10 to 20 s alone, so it needs headroom when the suite runs in parallel

  it('the old failure: a house shot used to put the eye a few centimetres off the cabin roof; now it stands clear in any direction the crew comes from', () => {
    for (let a = 0; a < 16; a++) {
      const ang = a / 16 * Math.PI * 2;
      const d = new Director(a + 3);
      d.setObstacles(bx);
      const actors: Actor[] = [
        { id: 'h0', side: 'home', post: 'open', x: 0.4, y: 0, z: 1.3, dead: false, gone: false },
        { id: 'r0', side: 'raider', x: Math.sin(ang) * 6, y: 0, z: Math.cos(ang) * 6, dead: false, gone: false },
      ];
      const s = d.update(0, actors, [{ t: 0, kind: 'alarm', what: 'dog' }], house, ground);
      expect(s.kind).toBe('house');
      const au = auditPose(s.eye, s.look, s.fov, bx, actors, ground);
      expect(au.inside).toBeNull();
      expect(au.nearest).toBeGreaterThanOrEqual(0.3);
      expect(au.visible).toBeGreaterThan(0);
    }
  });

  it('in the lead-in it varies its cuts (wide, the crew from the side, low at the gate), each held a few seconds and never the same twice running, and never a defender at the wall', () => {
    const d = new Director(4);
    d.setObstacles(bx);
    d.leadIn = true;
    const actors = cast(mulberry32(3));
    const cuts: Array<{ kind: string; at: number }> = [];
    let last = null as unknown;
    for (let t = 0; t < 40; t += 0.25) {
      const s = d.update(t, actors, [], house, ground);
      if (s !== last) { cuts.push({ kind: s.kind, at: t }); last = s; }
    }
    const kinds = new Set(cuts.map(c => c.kind));
    expect([...kinds].every(k => ['wide', 'raiders', 'gate'].includes(k))).toBe(true);
    expect(kinds.size).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < cuts.length; i++) {
      expect(cuts[i].kind).not.toBe(cuts[i - 1].kind);
      expect(cuts[i].at - cuts[i - 1].at).toBeGreaterThanOrEqual(3);
    }
  });

  it('pans after the unit it is about, and cuts away when that unit leaves the picture', () => {
    const d = new Director(8);
    d.setObstacles(bx);
    const actors: Actor[] = [
      { id: 'h0', side: 'home', post: 'open', x: 2, y: 0, z: 3, dead: false, gone: false },
      { id: 'r0', side: 'raider', x: 0, y: 0, z: 14, dead: false, gone: false },
    ];
    const s = d.update(0, actors, [{ t: 0, kind: 'say', text: 'Go!', who: 'r0' }], house, ground);
    const s0 = structuredClone(s);
    expect(s.kind).toBe('close');
    expect(s.track).toBe('r0');
    // the raider sprints sideways: the look follows
    for (let t = 0.25; t <= 1.5; t += 0.25) { actors[1].x += 0.8; d.update(t, actors, [], house, ground); }
    expect(s.look.x).toBeGreaterThan(s0.look.x + 0.5);
    // far enough to leave any frame: a new shot is cut
    for (let t = 1.75; t <= 6; t += 0.25) { actors[1].x += 2; d.update(t, actors, [], house, ground); }
    expect(d.shot).not.toBe(s);
  });

  it('cuts away at once when the one it is about falls', () => {
    const d = new Director(6);
    d.setObstacles(bx);
    const actors: Actor[] = [
      { id: 'h0', side: 'home', post: 'open', x: 2, y: 0, z: 3, dead: false, gone: false },
      { id: 'h1', side: 'home', post: 'open', x: -2, y: 0, z: 3, dead: false, gone: false },
      { id: 'r0', side: 'raider', x: 0, y: 0, z: 14, dead: false, gone: false },
    ];
    const s = d.update(0, actors, [{ t: 0, kind: 'say', text: 'Go!', who: 'h0' }], house, ground);
    expect(s.subject).toBe('h0');
    actors[0].dead = true;
    d.update(1.0, actors, [], house, ground);
    expect(d.shot).toBe(s);          // (a beat first: the minimum hold)
    const next = d.update(1.6, actors, [], house, ground);
    expect(next).not.toBe(s);
    expect(next.subjects ?? []).not.toContain('h0');
  });

  it('refuses a shot with the eye in a building, a roof dead ahead, or the subject behind the cabin', () => {
    const actors = [{ id: 'h0', side: 'home' as const, post: 'open', x: 0, y: 0, z: 3, dead: false, gone: false }];
    const base = { kind: 'house' as const, since: 0, hold: 5, fov: 58, drift: { x: 0, y: 0, z: 0 }, subjects: ['h0'], need: 1 };
    const ctx = ctxOf(actors);
    expect(shotProblems({ ...base, eye: { x: 0.2, y: 0.4, z: 0.1 }, look: { x: 0, y: 0.2, z: 3 } }, ctx).join()).toMatch(/inside/);
    expect(shotProblems({ ...base, eye: { x: 0, y: 0.5, z: 1.15 }, look: { x: 0, y: 0.6, z: -3 } }, ctx).join()).toMatch(/against|fills/);
    expect(shotProblems({ ...base, eye: { x: 0, y: 0.5, z: -3 }, look: { x: 0, y: 0.2, z: 3 } }, ctx).join()).toMatch(/subjects in frame/);
    expect(shotProblems({ ...base, eye: { x: 0, y: 0.5, z: 3.8 }, look: { x: 0, y: 0.2, z: 3 } }, ctx).join()).toMatch(/too close/);
    expect(shotProblems({ ...base, eye: { x: 2.5, y: 0.5, z: 6 }, look: { x: 0, y: 0.2, z: 3 } }, ctx)).toEqual([]);
  });
});

describe('night ground cover', () => {
  it('is left out of a night shot unless a bush fills the lens', () => {
    const actors = [{ id: 'h0', side: 'home' as const, post: 'open', x: 0, y: 0, z: 3, dead: false, gone: false }];
    const base = { kind: 'raiders' as const, since: 0, hold: 5, fov: 58, drift: { x: 0, y: 0, z: 0 }, subjects: ['h0'], need: 1 };
    const bush = [{ x0: -2, x1: 2, z0: 0.5, z1: 1.8, h: 0.6, kind: 'brush' as const }];
    const eye = { x: 0, y: 0.15, z: 0.7 }, look = { x: 0, y: 0.2, z: 3 };
    const ctx = { boxes: [] as Box[], ground: () => 0, actors: new Map(actors.map(a => [a.id, a])) };
    expect(shotProblems({ ...base, eye, look }, { ...ctx, brush: bush }).join()).toMatch(/bush covers.*night/);
    expect(shotProblems({ ...base, eye, look }, ctx).join()).not.toMatch(/bush/);
  });
});

describe('the embankment under a dome is ground to the shot camera', () => {
  it('raises the ground around the foot of a dome, out to the embankment\'s reach, and nowhere else', () => {
    const flat = () => 0, g = domeShotGround(flat, [{ x: 0, z: 0, r: 5, tier: 'arcology' }]);
    expect(g(5.2, 0)).toBeGreaterThan(0.05);       // just outside the shell: up to the stem wall's top
    expect(g(5.2, 0)).toBeGreaterThan(g(9, 0));      // and sloping away
    expect(g(14, 0)).toBe(0); expect(g(1, 1)).toBe(0); // beyond its reach and inside the shell: untouched
    expect(domeShotGround(flat, [])).toBe(flat);
  });
  it('a sealed fight never cuts to the house or the wall of the family', () => {
    expect(SEALED_ORDER).not.toContain('house'); expect(SEALED_ORDER).not.toContain('wall'); expect(SEALED_ORDER).toContain('raiders');
  });
});

describe('a dome\'s airlock modules are solid to the camera', () => {
  const mkDome = (kind: string) => { const g = place(3, 'hardcore', 'armed'); g.structures.push({ id: 'dm', kind, x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never); return g; };
  it.each(['dome_geodesic', 'dome_glass', 'dome_arcology'])('%s: every chamber (the person airlock and the vehicle port, side by side) is boxed from its inner door out past the shell', kind => {
    const g = mkDome(kind), dome = domesOf(g)[0], bx = obstaclesOf(g).filter(b => b.id === 'dome_airlock');
    expect(dome.airlocks.length).toBeGreaterThanOrEqual(2);
    const inBox = (x: number, z: number) => bx.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.h >= 0.5);
    for (const l of dome.airlocks) for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(inBox(l.inX + (l.outX - l.inX) * f, l.inZ + (l.outZ - l.inZ) * f), `${kind} airlock ${l.index} at ${f}`).toBe(true);
  });
  it('the old failure (a shot inside the glass dome\'s lock, the picture one dark panel): over many staged fights no shot puts the eye in or hugging a chamber, the gate shot included', { timeout: LONG_TEST_MS }, () => {
    const g = mkDome('dome_glass'), chambers = obstaclesOf(g).filter(b => b.id === 'dome_airlock'), all = [...boxes(), ...chambers];
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) for (const { s, actors } of cuts(seed, all)) {
      kinds.add(s.kind);
      for (const t of [0, s.hold / 2, s.hold]) {
        const p = poseAt(s, s.since + t), au = auditPose(p.eye, p.look, p.fov, all, actors, ground);
        expect(au.inside, `seed ${seed} ${s.kind} t=${t}`).toBeNull();
        for (const b of chambers) {
          const dx = Math.max(b.x0 - p.eye.x, 0, p.eye.x - b.x1), dz = Math.max(b.z0 - p.eye.z, 0, p.eye.z - b.z1);
          if (p.eye.y < b.h + 0.3) expect(Math.hypot(dx, dz), `seed ${seed} ${s.kind} t=${t}: the eye is ${Math.hypot(dx, dz).toFixed(2)} from a chamber`).toBeGreaterThanOrEqual(0.25);
        }
      }
    }
    expect(kinds.has('gate')).toBe(true);
  });
});

describe('a dome\'s opaque walls are solid to the camera and hide name tags', () => {
  const mk = (kind: string) => { const g = place(3, 'hardcore', 'armed'); g.structures.push({ id: 'dm', kind, x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never); return g; };
  const flat = () => 0;
  it('boxes the armored, roofed plant yard of an arcology as one solid block as tall as it is drawn', () => {
    const g = mk('dome_arcology'), d = domesOf(g)[0], yg = yardGeometry(d.tier, d.r, d.structure.rot)!;
    const yard = domeWallBoxes(d).filter(b => b.id === 'dome_yard');
    expect(yard.length).toBeGreaterThanOrEqual(4);
    const H = yardWallHeight(d.tier, yg) + YARD_ROOF;
    expect(H).toBeGreaterThanOrEqual(1.7);   // (armor as tall as the plant, 34 ft+, plus the roof: the old 0.58 box left the camera free to sit against a 1.5-unit wall)
    expect(yard.every(b => b.kind === 'building' && Math.abs(b.h - H) < 1e-9)).toBe(true);
    const inBox = (x: number, z: number) => yard.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
    for (const [cx, cz] of yg.corners) expect(inBox(cx + d.x, cz + d.z)).toBe(true);
    expect(inBox(yg.center[0] + d.x, yg.center[1] + d.z)).toBe(true);   // (the roof covers the middle too)
    expect(inBox(yg.center[0] + d.x + yg.er[0] * (yg.D / 2 + 0.5), yg.center[1] + d.z + yg.er[1] * (yg.D / 2 + 0.5))).toBe(false);   // (open ground beyond the outer wall)
    expect(obstaclesOf(g).filter(b => b.id === 'dome_yard').length).toBe(yard.length);
  });
  it('boxes each arcology entrance module (person airlock and vehicle port) from its inner door out past the shell, 1.5+ tall', () => {
    const g = mk('dome_arcology'), d = domesOf(g)[0], bx = obstaclesOf(g).filter(b => b.id === 'dome_airlock');
    expect(d.airlocks.length).toBeGreaterThanOrEqual(2);
    const inBox = (x: number, z: number, h = 0.5) => bx.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.h > h);
    for (const l of d.airlocks) {
      for (const f of [0.1, 0.5, 0.9]) expect(inBox(l.inX + (l.outX - l.inX) * f, l.inZ + (l.outZ - l.inZ) * f, 1.5)).toBe(true);
      // a unit inside its inner door, on the dome floor, is open
      expect(inBox(l.inX - Math.sin(l.angle) * 1.0, l.inZ - Math.cos(l.angle) * 1.0)).toBe(false);
    }
    // the tiles are tight: no tile is wider than a step plus the diagonal of a turned cell
    const tiles = vestibuleBoxes(d.airlocks[0], 1.55);
    expect(tiles.every(b => b.x1 - b.x0 < 0.75 && b.z1 - b.z0 < 0.75)).toBe(true);
  });
  it('boxes the arcology control block inside the shell, clear of the open middle of the floor', () => {
    const d = domesOf(mk('dome_arcology'))[0], cb = domeWallBoxes(d).filter(b => b.id === 'dome_control');
    expect(cb.length).toBeGreaterThanOrEqual(2);
    expect(cb.every(b => b.kind === 'building' && b.h >= 0.5)).toBe(true);
    for (const b of cb) expect(Math.hypot((b.x0 + b.x1) / 2 - d.x, (b.z0 + b.z1) / 2 - d.z)).toBeLessThan(d.r);   // (inside the shell)
    expect(cb.some(b => d.x >= b.x0 && d.x <= b.x1 && d.z >= b.z0 && d.z <= b.z1)).toBe(false);
    expect(domeWallBoxes(domesOf(mk('dome_glass'))[0]).some(b => b.id === 'dome_control')).toBe(false);
  });
  it('boxes a glass dome\'s low concrete yard wall as a ring that leaves the middle open', () => {
    const d = domesOf(mk('dome_glass'))[0], yg = yardGeometry(d.tier, d.r, d.structure.rot)!, yard = domeWallBoxes(d).filter(b => b.id === 'dome_yard_wall');
    expect(yard.length).toBeGreaterThanOrEqual(4);
    expect(yard.every(b => b.kind === 'wall' && Math.abs(b.h - YARD_H) < 1e-9)).toBe(true);
    for (const [cx, cz] of yg.corners) expect(yard.some(b => cx + d.x >= b.x0 && cx + d.x <= b.x1 && cz + d.z >= b.z0 && cz + d.z <= b.z1)).toBe(true);
    expect(yard.some(b => yg.center[0] + d.x >= b.x0 && yg.center[0] + d.x <= b.x1 && yg.center[1] + d.z >= b.z0 && yg.center[1] + d.z <= b.z1)).toBe(false);
  });
  it('boxes the arcology skirt band all round the shell, and not the glass dome\'s open lawn or the shell\'s inside', () => {
    const d = domesOf(mk('dome_arcology'))[0], skirt = domeWallBoxes(d).filter(b => b.id === 'dome_skirt');
    for (let a = 0; a < 6.28; a += 0.2) { const x = Math.sin(a) * d.r, z = Math.cos(a) * d.r; expect(skirt.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.h === SKIRT_H)).toBe(true); }
    expect(skirt.some(b => 0 >= b.x0 && 0 <= b.x1 && 0 >= b.z0 && 0 <= b.z1)).toBe(false);   // (the middle of the dome is open to a shot)
    const glass = domeWallBoxes(domesOf(mk('dome_glass'))[0]);
    expect(glass.some(b => b.id === 'dome_skirt')).toBe(false);
    expect(glass.some(b => b.id === 'dome_yard_wall')).toBe(true);
  });
  it('flags an eye against the yard wall and a name tag behind it', () => {
    const d = domesOf(mk('dome_arcology'))[0], yg = yardGeometry(d.tier, d.r, d.structure.rot)!, boxes = domeWallBoxes(d);
    const out = yg.er, mid = [yg.center[0] + d.x, yg.center[1] + d.z], edge = [mid[0] + out[0] * yg.D / 2, mid[1] + out[1] * yg.D / 2];
    // eye 0.05 off the outer face, low: against the wall
    const eye = { x: edge[0] + out[0] * 0.05, y: 0.3, z: edge[1] + out[1] * 0.05 };
    expect(boxes.some(b => nearBox(eye, b, flat, 0.12))).toBe(true);
    // a person in the yard's middle seen from well outside, through the wall: blocked; from above the wall top: clear
    // a tag over someone standing past the yard, seen from this side: hidden by the block; a person on the camera's own side of the yard: clear
    const head = { x: edge[0] - out[0] * (yg.D + 0.6), y: 0.3, z: edge[1] - out[1] * (yg.D + 0.6) };
    const far = { x: edge[0] + out[0] * 3, y: 0.3, z: edge[1] + out[1] * 3 };
    expect(blockedBetween(far, head, boxes, flat)).toBe(true);
    expect(blockedBetween(far, { x: far.x + out[0] * 2, y: 0.3, z: far.z + out[1] * 2 }, boxes, flat)).toBe(false);
  });
});

describe('a heavy-weapon strike on a dome shows the burst, not the plant yard in front of it', () => {
  it('cuts to a pose that sees the impact point with nothing solid between, whichever way the yard faces', () => {
    for (const rot of [0, 1, 2, 3]) {
      const g = place(3, 'hardcore', 'armed'); g.structures.push({ id: 'dm', kind: 'dome_arcology', x: 0, z: 0, rot, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never);
      const d0 = domesOf(g)[0], yg = yardGeometry(d0.tier, d0.r, d0.structure.rot)!, boxes = obstaclesOf(g);
      // the impact is on the shell 0.5 rad to one side of the yard; the firer stands 9 units out from it
      const a = yg.phi + 0.5, ox = Math.sin(a), oz = Math.cos(a), hit = { x: ox * d0.r, z: oz * d0.r };
      const ev = { t: 0, kind: 'heavy', unit: 'r0', weapon: 'rpg', x: hit.x, z: hit.z, y: 0.6, ox, oz, fx: hit.x + ox * 9, fz: hit.z + oz * 9, hold: 3 } as Extract<BattleEvent, { kind: 'heavy' }>;
      const actors: Actor[] = [{ id: 'r0', side: 'raider', x: ev.fx, y: 0, z: ev.fz, dead: false, gone: false }, { id: 'h0', side: 'home', post: 'open', x: 0, y: 0, z: 0, dead: false, gone: false }];
      const dir = new Director(5);
      dir.setObstacles(boxes);
      const s = dir.update(0, actors, [ev], { x: 0, y: 0, z: 0 }, ground);
      expect(s.kind).toBe('strike');
      expect(s.mustSee?.length).toBe(1);
      const bad = shotProblems(s, { boxes, ground, actors: new Map(actors.map(x => [x.id, x])) }).filter(p => /mark/.test(p));
      expect(bad).toEqual([]);
    }
  });
  it('refuses a strike pose whose burst is behind the yard block', () => {
    const g = place(3, 'hardcore', 'armed'); g.structures.push({ id: 'dm', kind: 'dome_arcology', x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never);
    const d0 = domesOf(g)[0], yg = yardGeometry(d0.tier, d0.r, 0)!, boxes = obstaclesOf(g);
    const mid = { x: yg.center[0] + yg.er[0] * (yg.D / 2 + 3), y: 0.7, z: yg.center[1] + yg.er[1] * (yg.D / 2 + 3) };
    const behind = { x: yg.center[0] - yg.er[0] * 1.5, y: 0.6, z: yg.center[1] - yg.er[1] * 1.5 };   // (inside the yard's inner side)
    const shot = { kind: 'strike', eye: mid, look: behind, fov: 58, since: 0, hold: 3, drift: { x: 0, y: 0, z: 0 }, mustSee: [behind], subjects: [] } as unknown as Shot;
    expect(shotProblems(shot, { boxes, ground, actors: new Map() }).join()).toMatch(/mark is hidden/);
    const open = { ...mid, x: mid.x + yg.et[0] * 4, z: mid.z + yg.et[1] * 4 };   // (open ground to the side, in front of the lens)
    expect(shotProblems({ ...shot, look: open, mustSee: [open] }, { boxes, ground, actors: new Map() }).join()).not.toMatch(/mark/);
  });
});

describe('obstaclesOf reads the buildings and the walls off a game', () => {
  it('boxes a finished cabin and a palisade run, and skips fields and cellars', () => {
    const g = newGame(1);
    g.structures.push({ id: 's1', kind: 'timber_cabin', x: 4, z: 4, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 }, { id: 's2', kind: 'field', x: 0, z: 0, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
    g.perimeter.push({ id: 'p1', kind: 'log_palisade', pts: [[0, 0], [6, 0]], gates: [], done: 1, hours: 1, supplied: true, finishedAt: 0 } as never);
    const bxs = obstaclesOf(g);
    const cabin = bxs.filter(b => b.kind === 'building' && b.h > 1);
    expect(cabin.length).toBe(1);
    expect(bxs.some(b => b.kind === 'building' && b.h < 0.5)).toBe(true);   // (the porch deck)
    expect(cabin[0].x0 < 4 && cabin[0].x1 > 4 && cabin[0].z0 < 4 && cabin[0].z1 > 4).toBe(true);
    expect(cabin[0].h).toBeGreaterThan(1);
    const walls = bxs.filter(b => b.kind === 'wall');
    expect(walls.length).toBeGreaterThanOrEqual(7);
    expect(Math.min(...walls.map(w => w.x0))).toBeLessThan(0.01);
    expect(Math.max(...walls.map(w => w.x1))).toBeGreaterThan(5.99);
  });
});

/** A pine at (x, z): trunk and crown, as the camera sees it. */
const pine = (x: number, z: number, scale = 1.6) => treeBoxes([{ x, z, y: 0, scale, kind: 'conifer', sx: 1, sy: 1 }], { x, z }, 5);

describe('the daylight lead-in puts the crew in the picture, large, and varies its frames', () => {
  const bx = boxes();
  /** Every lead-in cut of a staged daylight approach, one director per scene index. */
  function leadCuts(seed: number, scene: number, night: boolean) {
    const r = mulberry32(seed * 11 + 5);
    const d = new Director(seed);
    d.setObstacles(bx); d.leadIn = true; d.night = night; d.variant = scene;
    const actors = cast(r);
    const out: Array<{ s: Shot; actors: Actor[] }> = [];
    let last: Shot | null = null;
    for (let t = 0; t < 30; t += 0.25) {
      const s = d.update(t, actors, [], house, ground);
      if (s !== last) { out.push({ s: structuredClone(s), actors: actors.map(a => ({ ...a })) }); last = s; }
    }
    return { out, d };
  }

  it('framing audit: by day every lead-in cut shows raiders at least 20 px tall (a 720-line picture), unblocked, with no fallback cut', { timeout: LONG_TEST_MS }, () => {
    let n = 0;
    for (let seed = 1; seed <= 20; seed++) for (let scene = 0; scene < 4; scene++) {
      const { out, d } = leadCuts(seed, scene, false);
      expect(d.fallbacks, `seed ${seed} scene ${scene}`).toBe(0);
      expect(d.softened, `seed ${seed} scene ${scene}: the pixel rule had to be relaxed`).toBe(0);
      for (const { s, actors } of out) {
        n++;
        const p = poseAt(s, s.since), au = auditPose(p.eye, p.look, p.fov, bx, actors, ground);
        expect(au.raiderPx, `seed ${seed} scene ${scene} ${s.kind}: crew size in the frame`).toBeGreaterThanOrEqual(20);
        expect(au.visible).toBeGreaterThan(0);
        expect(shotProblems(s, { boxes: bx, ground, actors: new Map(actors.map(a => [a.id, a])) })).toEqual([]);
      }
    }
    expect(n).toBeGreaterThan(100);
  });   // heavy: multi-seed sim, about 10 to 20 s alone, so it needs headroom when the suite runs in parallel

  it('a crew far out (beyond 3.6 wall radii) gets two pictures of the compound, one far and one close, with no camera inside geometry', { timeout: LONG_TEST_MS }, () => {
    const dists: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const r = mulberry32(seed * 7 + 3), d = new Director(seed);
      d.setObstacles(bx); d.leadIn = true; d.night = false; d.variant = seed % 3;
      const actors = cast(r).filter(a => a.id !== 'rw' && a.id !== 'rb').map(a => (a.side === 'raider' ? { ...a, z: a.z + 36 } : a));
      let last: Shot | null = null;
      for (let t = 0; t < 40; t += 0.25) {
        const s = d.update(t, actors, [], house, ground);
        if (s === last) continue;
        last = s;
        expect(shotProblems(s, { boxes: bx, ground, actors: new Map(actors.map(a => [a.id, a])) }), `seed ${seed} t ${t} ${s.kind}`).toEqual([]);
        if (s.kind !== 'wide') continue;
        dists.push(Math.hypot(s.eye.x - house.x, s.eye.z - house.z));
      }
    }
    // the closer picture sits well inside the usual one (about 1.1 to 1.7 wall radii out against 2.1 to 3.0)
    expect(Math.min(...dists)).toBeLessThan(0.75 * Math.max(...dists));
  });

  it('by day a wide cut on a crew still far from the house shows the crew at least 14 px tall', () => {
    let n = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const d = new Director(seed);
      d.setObstacles(bx); d.night = false; d.variant = seed % 3;
      const actors = cast(mulberry32(seed * 3 + 1));
      d.update(0, actors, [], house, ground);
      const s = d.update(4, actors, [{ t: 4, kind: 'breach' } as never], house, ground);
      expect(s.kind).toBe('wide');
      expect(d.fallbacks).toBe(0);
      const p = poseAt(s, s.since), au = auditPose(p.eye, p.look, p.fov, bx, actors, ground);
      expect(au.raiderPx, `seed ${seed}`).toBeGreaterThanOrEqual(14);
      n++;
    }
    expect(n).toBe(16);
  });

  it('two scenes never open on the same frame, and a scene never repeats its own', { timeout: LONG_TEST_MS }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      // one director for the whole raid, as the player has: each scene starts afresh (no shot yet) with the lead-in on
      const d = new Director(seed);
      d.setObstacles(bx); d.night = false;
      const actors = cast(mulberry32(seed * 11 + 5));
      const firsts: Shot[] = [];
      for (let scene = 0; scene < 4; scene++) {   // (a day raid has two scenes at most, a night siege five; the daylight opener is the tight one)
        d.variant = scene; d.leadIn = true; d.shot = null;
        const cuts: Shot[] = [];
        let last: Shot | null = null;
        for (let t = scene * 40; t < scene * 40 + 30; t += 0.25) {
          const s = d.update(t, actors, [], house, ground);
          if (s !== last) { cuts.push(structuredClone(s)); last = s; }
        }
        firsts.push(cuts[0]);
        for (let i = 1; i < cuts.length; i++) expect(cuts[i].kind === cuts[i - 1].kind && Math.hypot(cuts[i].eye.x - cuts[i - 1].eye.x, cuts[i].eye.z - cuts[i - 1].eye.z) < 1.8, `seed ${seed} scene ${scene} repeats itself`).toBe(false);
      }
      for (let i = 0; i < firsts.length; i++) for (let j = i + 1; j < firsts.length; j++) {
        const a = firsts[i], b = firsts[j];
        const same = Math.abs(a.fov - b.fov) < 3 && Math.hypot(a.eye.x - b.eye.x, a.eye.z - b.eye.z) < 1.8 && Math.abs(Math.atan2(a.look.x - a.eye.x, a.look.z - a.eye.z) - Math.atan2(b.look.x - b.eye.x, b.look.z - b.eye.z)) < 0.45;
        expect(same, `seed ${seed}: scenes ${i} and ${j} open on one frame`).toBe(false);
      }
    }
  });   // heavy: multi-seed sim, about 10 to 20 s alone, so it needs headroom when the suite runs in parallel

  it('the night lead-in has a pixel rule of its own, lower than the day one', () => {
    expect(minSubjectPx('wide', true)).toBeLessThan(minSubjectPx('wide', false));
    expect(minSubjectPx('wide', true)).toBeGreaterThanOrEqual(16);
    expect(minSubjectPx('wide', false)).toBeGreaterThanOrEqual(28);
    const { out } = leadCuts(3, 0, true);
    for (const c of out) if (c.s.kind === 'wide' || c.s.kind === 'raiders' || c.s.kind === 'gate') expect(c.s.minPx ?? 0, c.s.kind).toBeGreaterThan(0);
  });

  it('measures a figure the way the picture draws it', () => {
    // 0.28 tall, 6 units away, a 54 degree lens, 720 lines: about 0.28 / (2 * 6 * 0.51) * 720
    expect(figurePx({ x: 0, y: 0.17, z: 0 }, { x: 0, y: 0.17, z: 6 }, 54)).toBeCloseTo(0.28 * 720 / (2 * 6 * Math.tan(27 * Math.PI / 180)), 3);
  });
});

describe('the lens stays clear of trees and hillsides', () => {
  it('refuses a trunk across the lens, a wall of trees, and a hillside, and passes open ground and a tree seen past a subject', () => {
    const eye = { x: 0, y: 0.5, z: 0 }, look = { x: 0, y: 0.4, z: 8 };
    expect(lensProblem(eye, look, 54, pine(0.2, 2), ground)).toMatch(/lens/);                       // a pine 2 units out, a little off the axis
    expect(lensProblem(eye, look, 54, pine(-2.6, 1.9, 0.5), ground)).toBeNull();                       // (a sapling beside the frame: it is out of the picture)
    const wall = [-2.4, -1.2, 0, 1.2, 2.4].flatMap(tx => pine(tx, 4.2));
    expect(lensProblem(eye, look, 54, wall, ground)).not.toBeNull();
    expect(lensProblem(eye, look, 54, [], (_x, z) => (z > 1.5 ? (z - 1.5) * 0.6 : 0))).toMatch(/hillside/);   // a slope rising 0.6 per unit ahead
    expect(lensProblem(eye, look, 54, [], () => 0)).toBeNull();
    expect(lensProblem(eye, look, 54, pine(0, 7), ground)).toBeNull();                                // a tree at the far end of the lens is scenery
  });

  it('the director cuts clear of a grove between the camera and the crew', { timeout: LONG_TEST_MS }, () => {
    const bx = [...boxes()];
    // a grove around the yard, so the first angles are cluttered
    for (let a = 0; a < 14; a++) bx.push(...pine(Math.cos(a) * 11 + 1, Math.sin(a) * 11 + 12, 1.4 + (a % 3) * 0.4));
    for (let seed = 1; seed <= 10; seed++) {
      const r = mulberry32(seed), d = new Director(seed);
      d.setObstacles(bx); d.leadIn = true; d.night = false; d.variant = seed;
      const actors = cast(r);
      let last: Shot | null = null;
      for (let t = 0; t < 20; t += 0.25) {
        const s = d.update(t, actors, [], house, ground);
        if (s === last) continue;
        last = s;   // (judged as cut: the operator pans after the unit afterwards, and re-checks the lens every half second)
        const trees = bx.filter(b => b.kind === 'tree');
        for (const k of [0, Math.min(s.hold, 12) / 2, Math.min(s.hold, 12)]) { const p = poseAt(s, s.since + k); expect(lensProblem(p.eye, p.look, p.fov, trees, ground), `seed ${seed} ${s.kind}`).toBeNull(); }
      }
      expect(d.fallbacks, `seed ${seed}`).toBe(0);
    }
  });   // heavy: multi-seed sim, about 10 to 20 s alone, so it needs headroom when the suite runs in parallel

  it('treeBoxes gives each tree a trunk and a floating crown, nearest first, and skips shrubs', () => {
    const t = (x: number, z: number, scale: number) => ({ x, z, y: 0, scale, kind: 'conifer', sx: 1, sy: 1 });
    const out = treeBoxes([t(30, 0, 1), t(3, 0, 1.5), t(2, 0, 0.2), t(200, 0, 1)], { x: 0, z: 0 }, 70);
    expect(out.length).toBe(4);                      // two trees x (trunk + crown); the shrub and the far tree are out
    expect(out[0].x0).toBeGreaterThan(1);            // the near one first
    expect(out.every(b => b.kind === 'tree')).toBe(true);
    expect(out.filter(b => b.y0 !== undefined).length).toBe(2);
  });
});

describe('the light word follows the sky, not the hour the raid began', () => {
  it('names night, dawn, day and dusk by the day phase', () => {
    expect(lightLabel(2.25)).toBe('Night');
    expect(lightLabel(5.0)).toBe('Night');
    expect(lightLabel(5.4)).toBe('Night');
    expect(lightLabel(5.9)).toBe('Dawn');           // 'NIGHT 5:46 AM' in the QA run, with the sky already lifting
    expect(lightLabel(6.2)).toBe('Dawn');
    expect(lightLabel(6.13)).toBe('Dawn');          // the "NIGHT 6:08 AM" over a bright dawn
    expect(lightLabel(7.3)).toBe('Dawn');
    expect(lightLabel(10)).toBe('Day');
    expect(lightLabel(14)).toBe('Day');
    expect(lightLabel(18.4)).toBe('Dusk');
    expect(lightLabel(19.9)).toBe('Dusk');
    expect(lightLabel(20.6)).toBe('Night');
    expect(lightLabel(23.9)).toBe('Night');
    expect(lightLabel(30)).toBe('Dawn');              // wraps
  });
});

describe('every scene of every raid has a caption for each part', () => {
  const crews: EncounterKind[] = ['gang', 'militia', 'patrol', 'requisition', 'looters', 'break_in', 'horde'];
  it('lead, fight and tail are never empty, by day or by night, for any crew', () => {
    const kinds = new Set<SceneKind>();
    for (const crew of crews) for (const hour of [2.25, 5.75, 9, 14, 18.5, 21]) for (const fought of [true, false]) for (let seed = 1; seed <= 12; seed++) {
      const plan = planSiege({ kind: crew, size: 4 + (seed % 7), temper: seed % 2 ? 'hard' as const : 'savage' as const, hour, seed, fought, fightSeconds: fought ? 60 : null });
      for (const sc of plan.scenes) {
        kinds.add(sc.kind);
        for (const part of ['lead', 'fight', 'tail'] as const) expect(sceneCaption(plan, sc, part, seed).trim().length, `${crew} ${sc.kind} ${part} @${hour}`).toBeGreaterThan(8);
        if (sc.gap > 0) expect(sceneCaption(plan, sc, 'gap', seed)).toMatch(/later/);
      }
      expect(segments(plan).length).toBeGreaterThan(0);
    }
    for (const k of ['gate', 'probe', 'harass', 'fires', 'assault'] as const) expect(kinds.has(k), k).toBe(true);
  });
});


describe('a bush close to the camera may not fill the picture', () => {
  const bush: Box = { x0: -1.5, x1: 1.5, z0: 0.3, z1: 0.9, h: 0.6, kind: 'brush' };
  const eye = { x: 0, y: 0.3, z: 0 }, look = { x: 0, y: 0.25, z: 4 };
  it('flags a leaf wall just ahead of the lens, and not one far away or beside the view', () => {
    expect(brushCover(eye, look, 42, [bush], ground)).toBeGreaterThan(MAX_BRUSH_COVER);
    expect(brushCover({ x: 0, y: 0.3, z: -6 }, look, 42, [bush], ground)).toBe(0);
    expect(brushCover({ x: 4, y: 0.3, z: 0 }, look, 42, [bush], ground)).toBe(0);
  });
  it('shotProblems rejects such a shot', () => {
    const s = { kind: 'close', since: 0, hold: 3, eye, look, fov: 42, drift: { x: 0, y: 0, z: 0 }, subjects: [] } as unknown as Shot;
    const bad = shotProblems(s, { boxes: [bush], ground, live: false, actors: new Map() });
    expect(bad.some(p => p.includes('bush'))).toBe(true);
  });
});

describe('a surface close to the camera may not fill the picture', () => {
  const roof: Box = { x0: -3, x1: 3, z0: -3, z1: 3, h: 1.3, kind: 'building' };
  const wall: Box = { x0: -6, x1: 6, z0: 0.5, z1: 0.7, h: 0.6, kind: 'wall' };
  it('flags a roof skimmed from just above, and a wall the camera is pressed against', () => {
    // 0.2 above the roof, looking along it: a flat grey plane over the picture
    expect(surfaceCover({ x: -2.8, y: 1.45, z: 0 }, { x: 2, y: 0.9, z: 0 }, 42, [roof], ground)).toBeGreaterThan(MAX_SURFACE_COVER);
    // 0.25 from a wall, looking at it low: half the picture is wall
    expect(surfaceCover({ x: 0, y: 0.3, z: 0.2 }, { x: 0, y: 0.25, z: 3 }, 42, [wall], ground)).toBeGreaterThan(MAX_SURFACE_COVER);
  });
  it('reads nothing for an open yard, and for a house seen from across it', () => {
    expect(surfaceCover({ x: 0, y: 1, z: -12 }, { x: 0, y: 0.2, z: 0 }, 42, [roof, wall], ground)).toBe(0);
    expect(surfaceCover({ x: 0, y: 0.8, z: -8 }, { x: 0, y: 0.3, z: -3.2 }, 42, [roof], ground)).toBeLessThan(0.1);
  });
  it('picks the eye with the least surface in the way', () => {
    const look = { x: 0, y: 0.2, z: 3 };
    const bad = { x: 0, y: 0.3, z: 0.25 }, good = { x: 0, y: 1.2, z: -3 };
    expect(bestEye([bad, good], look, 42, [wall], ground, 0.1)).toEqual(good);
  });
});

describe('a house wall a few metres off may not fill a third of the picture (the "Probing the line" gable)', () => {
  // the night invasion at 2:21 AM: an over-the-shoulder shot from beside the house, a gable wall 1.8 units off the lens and nothing of it touching the eye
  const gable: Box = { x0: -1, x1: 4, z0: 1.8, z1: 6, h: 1.1, kind: 'building' };
  const eye = { x: 0.2, y: 0.5, z: 0 }, aim = { x: 4, y: 0.4, z: 6 };
  it('reads a gable wall beside the lens as a wall, though the old near-surface test passes it', () => {
    expect(surfaceCover(eye, aim, 50, [gable], ground)).toBeLessThanOrEqual(MAX_SURFACE_COVER);
    expect(wallCover(eye, aim, 50, [gable], ground)).toBeGreaterThan(MAX_WALL_COVER);
  });
  it('reads a house across the yard, and a tree crown close by, as nothing', () => {
    expect(wallCover({ x: 0, y: 0.8, z: -8 }, { x: 0, y: 0.3, z: -3.2 }, 50, [gable], ground)).toBe(0);
    expect(wallCover(eye, aim, 50, [{ x0: 0, x1: 3.5, z0: 1.8, z1: 6, h: 1.1, kind: 'tree' }], ground)).toBe(0);
  });
  it('shotProblems refuses the shot, and bestEye prefers the eye with the wall out of the picture', () => {
    const shot: Shot = { kind: 'wall', eye, look: aim, fov: 50, since: 0, hold: 4, drift: { x: 0, y: 0, z: 0 } };
    expect(shotProblems(shot, { boxes: [gable], ground, actors: new Map() }).some(p => p.includes('a wall covers'))).toBe(true);
    const away = { x: 0.2, y: 0.5, z: -8 };
    expect(bestEye([eye, away], aim, 50, [gable], ground, 0.1)).toEqual(away);
  });
});

describe('eyeOutOfTrees: the glide back and the raid prompt never put the eye inside a tree', () => {
  const ground = () => 0;
  const trunk: Box = { x0: -0.1, x1: 0.1, z0: -0.1, z1: 0.1, h: 3, kind: 'tree' };
  const crown: Box = { x0: -1, x1: 1, z0: -1, z1: 1, h: 3, y0: 0.25, kind: 'tree' };
  const inBox = (p: { x: number; y: number; z: number }, b: Box) => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && p.y < b.h && p.y > (b.y0 ?? 0);

  it('an eye in a crown is moved to its nearest edge, at the same height', () => {
    const out = eyeOutOfTrees({ x: 0.7, y: 1, z: 0.2 }, [trunk, crown], ground);
    expect(inBox(out, crown)).toBe(false);
    expect(out.y).toBe(1);
    expect(Math.hypot(out.x - 0.7, out.z - 0.2)).toBeLessThan(0.6);
  });
  it('an eye above the crown or under it (below the crown, above the ground) is left alone', () => {
    expect(eyeOutOfTrees({ x: 0.2, y: 4, z: 0.2 }, [crown], ground)).toEqual({ x: 0.2, y: 4, z: 0.2 });
    expect(eyeOutOfTrees({ x: 0.2, y: 0.1, z: 0.2 }, [crown], ground)).toEqual({ x: 0.2, y: 0.1, z: 0.2 });
  });
  it('an eye in the open and bushes are left alone; two trees side by side are both cleared', () => {
    expect(eyeOutOfTrees({ x: 5, y: 1, z: 5 }, [crown], ground)).toEqual({ x: 5, y: 1, z: 5 });
    expect(eyeOutOfTrees({ x: 0, y: 1, z: 0 }, [{ ...crown, kind: 'brush' }], ground)).toEqual({ x: 0, y: 1, z: 0 });
    const b2: Box = { ...crown, x0: 0.9, x1: 2.9 };
    const out = eyeOutOfTrees({ x: 0.95, y: 1, z: 0 }, [crown, b2], ground);
    expect(inBox(out, crown)).toBe(false);
    expect(inBox(out, b2)).toBe(false);
  });
});

describe('arson is shown: the camera cuts to the burning building, with the flames over its roof in frame and unblocked', () => {
  it('cuts to a fire shot at the cabin a moment after it is lit, in several seeds, clear of the geometry', () => {
    const bx = boxes();
    for (let seed = 1; seed <= 12; seed++) {
      const r = mulberry32(seed * 11), d = new Director(seed);
      d.setObstacles(bx);
      const actors = cast(r), ctx = { boxes: bx, ground, actors: new Map(actors.map(a => [a.id, a])) };
      d.update(0, actors, [], house, ground);
      const s = d.update(1, actors, [{ t: 1, kind: 'fire', structure: 'house', x: 0, z: 0 } as BattleEvent], house, ground);
      expect(s.kind, `seed ${seed}`).toBe('fire');
      expect(s.mustSee?.length, 'a mark on the flames').toBe(1);
      expect(shotProblems(s, ctx), `seed ${seed}`).toEqual([]);
      expect(inFrame(s.eye, s.look, s.fov, s.mustSee![0])).toBe(true);
    }
  }, 120_000);
});

describe('the establishing shot keeps a fir trunk out of the foreground (night "At the gate")', () => {
  const fir: Box = { x0: -0.4, x1: 0.4, z0: 2, z1: 2.8, h: 2.2, kind: 'tree' };
  const look = { x: 0, y: 0.3, z: 12 };
  it('flags a tall tree a few units ahead on the lens line, and not one beside it, behind it or below the line', () => {
    expect(trunkInLine({ x: 0, y: 0.9, z: 0 }, look, [fir], ground)).toBe(true);
    expect(trunkInLine({ x: 6, y: 0.9, z: 0 }, { x: 6, y: 0.3, z: 12 }, [fir], ground)).toBe(false);
    expect(trunkInLine({ x: 0, y: 0.9, z: 5 }, look, [fir], ground)).toBe(false);
    expect(trunkInLine({ x: 0, y: 3.5, z: 0 }, { x: 0, y: 3.4, z: 12 }, [fir], ground)).toBe(false);
    expect(trunkInLine({ x: 0, y: 0.9, z: 0 }, look, [{ ...fir, kind: 'brush' }], ground)).toBe(false);
  });
  it('flags a row of firs below the lens line that fills the bottom of an aerial frame, and not firs far behind the eye or out to the side', () => {
    const row: Box[] = [-3, -1, 1, 3].map(x => ({ x0: x - 0.3, x1: x + 0.3, z0: 4, z1: 4.6, h: 0.9, kind: 'tree' as const }));
    expect(trunkInLine({ x: 0, y: 1.2, z: 0 }, { x: 0, y: 0.2, z: 12 }, row, ground)).toBe(true);
    expect(trunkInLine({ x: 0, y: 1.2, z: 0 }, { x: 0, y: 0.2, z: 12 }, row.map(b => ({ ...b, z0: 30, z1: 30.6 })), ground)).toBe(false);
    expect(trunkInLine({ x: 0, y: 1.2, z: 0 }, { x: 0, y: 0.2, z: 12 }, row.map(b => ({ ...b, x0: b.x0 + 30, x1: b.x1 + 30 })), ground)).toBe(false);
  });
});

describe('carBoxes: parked world vehicles as camera keep-outs', () => {
  it('covers the whole body (hood, cab and bed) at any heading, and nothing far from it', () => {
    for (const rot of [0, 0.7, 1.9, 3.3]) {
      const car = { x: 20, z: -6, rot, hw: 0.17, hl: 0.4, h: 0.3 }, boxes = carBoxes([car]);
      const hit = (x: number, z: number, y: number): boolean => boxes.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y < b.h);
      for (const along of [-0.38, -0.21, 0.013, 0.19, 0.38]) for (const across of [-0.15, 0, 0.15]) {
        const x = car.x + Math.sin(rot) * along + Math.cos(rot) * across, z = car.z + Math.cos(rot) * along - Math.sin(rot) * across;
        expect(hit(x, z, 0.2)).toBe(true);
      }
      expect(hit(car.x + 1.5, car.z, 0.2)).toBe(false);
      expect(hit(car.x, car.z, 1)).toBe(false);   // (a camera well above the roof is free)
    }
  });
  it('a pose a hand from the hood is inside a box (the director rejects it)', () => {
    const car = { x: 0, z: 0, rot: 0, hw: 0.17, hl: 0.4, h: 0.3 }, boxes = carBoxes([car]);
    expect(boxes.some(b => 0 > b.x0 && 0 < b.x1 && 0.45 > b.z0 && 0.45 < b.z1)).toBe(true);
  });
});

describe('carBoxes with the real fleet sizes drive the director', () => {
  const ground = () => 0;
  it('a low eye a hand off the family truck hood is rejected for a clear one (bestEye)', () => {
    const sz = VEHICLE_SIZE.pickup, truck = { x: 10, z: 10, rot: 0.6, hw: sz.w / 2, hl: sz.l / 2, h: sz.h }, boxes = carBoxes([truck]);
    const fwd = { x: Math.sin(truck.rot), z: Math.cos(truck.rot) };
    const bad = { x: truck.x + fwd.x * (truck.hl + 0.05), y: 0.18, z: truck.z + fwd.z * (truck.hl + 0.05) };   // (against the hood)
    const good = { x: truck.x + fwd.x * 3, y: 0.3, z: truck.z + fwd.z * 3 + 1 }, look = { x: truck.x + fwd.x * 6, y: 0.2, z: truck.z + fwd.z * 6 };
    expect(boxes.some(b => nearBox(bad, b, ground, 0.1))).toBe(true);
    expect(boxes.some(b => nearBox(good, b, ground, 0.1))).toBe(false);
    expect(bestEye([bad, good], look, 42, boxes, ground, 0.1)).toEqual(good);
  });
});
