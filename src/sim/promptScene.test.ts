import { describe, expect, it } from 'vitest';
import { promptScene } from './promptScene';
import { promptView } from './siege';
import { raidRoad } from './roadSide';
import { newGame, type GameState } from './state';
import { CLASSIC } from './site';
import { parseLayout } from './layout';
import { promptOrbit } from '../game/battle/promptView';
import type { RegionId } from './regions';

const place = (region: RegionId, lay: string, seed: number): GameState => newGame(seed, undefined, undefined, { site: { ...CLASSIC, region, layout: parseLayout(lay) } });
const enc = (size: number, id = 'e1') => ({ kind: 'gang' as const, size, id, day: 40, armed: true, temper: 'hard' as const });
const PLACES = (['mountain_west', 'plains', 'ozarks', 'appalachia'] as RegionId[]).flatMap(r => ['facing:E,road:straight', 'facing:S,road:across', 'facing:W,road:cornerR', 'facing:N,road:bend'].map((l, i) => place(r, l, 7 + i)));

describe('the picture behind the gate card', () => {
  it('has the trucks and the men its line speaks of, outside the gate on the road the raid comes by', () => {
    for (const g of PLACES) for (const size of [2, 6, 11]) for (const hour of [2, 13]) for (let i = 0; i < 6; i++) {
      const s = { ...g, seed: i }, e = enc(size), b = promptScene(s, e, hour)!, v = promptView(s, e, hour);
      expect(b.waiting!.trucks.length).toBe(v.picture!.trucks);
      if (/trucks|two vehicles|more than one/i.test(v.line)) expect(b.waiting!.trucks.length).toBe(2);
      if (/truck|pickup|vehicle|engine|headlights/i.test(v.line)) expect(b.waiting!.trucks.length).toBeGreaterThan(0);
      expect(b.units.length).toBe(Math.min(8, size));
      const gate = raidRoad(s, e.id).gate;
      for (const u of b.units) expect(Math.hypot(u.x - gate[0], u.z - gate[1]), v.line).toBeLessThan(14);
      // nobody stands in a truck, and no two men on one spot
      for (const u of b.units) for (const t of b.waiting!.trucks) { const c = Math.cos(t.rot), n = Math.sin(t.rot), dx = u.x - t.x, dz = u.z - t.z; expect(Math.abs(dx * c - dz * n) < 0.2 && Math.abs(dx * n + dz * c) < 0.5, `${v.line} ${u.id}`).toBe(false); }
      for (const a of b.units) for (const c of b.units) if (a !== c) expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeGreaterThan(0.15);
    }
  });
  it('is made from the game and leaves it as it was; a break-in has none', () => {
    const g = place('plains', 'facing:E,road:straight', 7), was = JSON.stringify(g);
    promptScene(g, enc(6), 13); expect(JSON.stringify(g)).toBe(was);
    expect(promptScene(g, { ...enc(2), kind: 'break_in' }, 2)).toBeNull();
  });
  it('the camera settles where the whole group stands left of the gate card', () => {
    for (const g of PLACES) for (const size of [3, 8]) {
      const b = promptScene(g, enc(size), 13)!, o = promptOrbit(b, [], () => 0, 50)!;
      expect(o).not.toBeNull();
      const ex = o.x + Math.sin(o.yaw) * Math.cos(o.pitch) * o.radius, ez = o.z + Math.cos(o.yaw) * Math.cos(o.pitch) * o.radius, fx = o.x - ex, fz = o.z - ez, l = Math.hypot(fx, fz);
      const side = (p: { x: number; z: number }) => (-(p.x - ex) * fz / l + (p.z - ez) * fx / l) / (((p.x - ex) * fx + (p.z - ez) * fz) / l * Math.tan(25 * Math.PI / 180) * 1.6);
      for (const p of [...b.units, ...b.waiting!.trucks]) { expect(side(p)).toBeLessThan(0.3); if (b.waiting!.trucks.includes(p as never)) expect(side(p)).toBeGreaterThan(-1); }
      expect(o.pitch).toBeLessThan(0.6);
    }
  });
});
