import { Director, type Actor, type Box, type Shot } from './director';
import { treeBoxes } from './cameraObstacles';
import { mulberry32 } from '../../sim/rng';
import type { BattleEvent } from '../../sim/battleTypes';

/** Shared staging for the camera-shot tests (cameraShots*.test.ts): the cabin and palisade, the cast, the staged fights. */
export const ground = () => 0;
export const house = { x: 0, y: 0, z: 0 };
/** A cabin 3 x 2 units at the origin (roof 1.3), a tower at the north-east corner and a palisade square 9 out. */
export const boxes = (): Box[] => {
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

export const cast = (r: () => number): Actor[] => {
  const a: Actor[] = [];
  // defenders: at the cabin walls (even hard against them), on the tower, along the palisade, in the yard
  const posts: Array<[number, number, number, string]> = [[-1.7, 0.2, 0, 'open'], [0, 1.15, 0, 'open'], [1.6, -0.9, 0, 'open'], [8, 0.9, 8, 'tower'], [3, 0, 8.6, 'wall'], [-5, 0, 8.6, 'wall'], [2, 0, 3, 'open'], [-3.4, 0, -3.4, 'open']];
  posts.forEach(([x, y, z, post], i) => a.push({ id: `h${i}`, side: 'home', post, x: x + (r() - 0.5) * 0.4, y, z: z + (r() - 0.5) * 0.4, dead: false, gone: false }));
  for (let i = 0; i < 6; i++) a.push({ id: i ? `r${i}` : 'r0', side: 'raider', x: -6 + r() * 12, y: 0, z: 13 + r() * 8, dead: false, gone: false });
  // a few raiders at the wall, one by the cabin's back
  a.push({ id: 'rw', side: 'raider', x: 2, y: 0, z: 9.8, dead: false, gone: false }, { id: 'rb', side: 'raider', x: 0.3, y: 0, z: -1.4, dead: false, gone: false });
  return a;
};

export const events = (r: () => number, a: Actor[]): BattleEvent[] => {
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
export type Cut = { s: Shot; actors: Actor[]; fb: number };
/** The staged fight for a seed on an obstacle set, run once per (set, seed): the tests below only read the cuts, and several walk the same seeds over the same boxes. */
const cutMemo = new WeakMap<Box[], Map<number, Cut[]>>();
export function cuts(seed: number, obstacles: Box[]): Cut[] {
  let m = cutMemo.get(obstacles); if (!m) { m = new Map(); cutMemo.set(obstacles, m); }
  let v = m.get(seed); if (!v) { v = runCuts(seed, obstacles); m.set(seed, v); }
  return v;
}
export function runCuts(seed: number, obstacles: Box[]): Cut[] {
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

/** A pine at (x, z): trunk and crown, as the camera sees it. */
export const pine = (x: number, z: number, scale = 1.6) => treeBoxes([{ x, z, y: 0, scale, kind: 'conifer', sx: 1, sy: 1 }], { x, z }, 5);
